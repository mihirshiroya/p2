package io.edgefabric;

import java.io.IOException;
import java.security.*;
import java.security.spec.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import static io.edgefabric.Checks.*;
import static java.nio.charset.StandardCharsets.UTF_8;

@RestController
@RequestMapping("/api/v1")
class Rollout {
    private final Registry registry;
    private final JdbcTemplate db;
    private final KeyPair key;

    Rollout(Registry registry,@Value("${EF_SIGNING_KEY:}") String priv,
            @Value("${EF_PUBLIC_KEY:}") String pub) throws GeneralSecurityException {
        this.registry = registry;
        db = registry.db();
        if (priv.isEmpty() && pub.isEmpty()) {
            key = KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
        } else {
            var keys = KeyFactory.getInstance("Ed25519");
            key = new KeyPair(keys.generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(pub))),
                keys.generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(priv))));
            var verifier = Signature.getInstance("Ed25519");
            verifier.initVerify(key.getPublic());
            verifier.update("test".getBytes(UTF_8));
            require(verifier.verify(Base64.getDecoder().decode(sign("test"))),"Mismatched signing keys");
        }
    }

    private String sign(String message) {
        try {
            var signer = Signature.getInstance("Ed25519");
            signer.initSign(key.getPrivate());
            signer.update(message.getBytes(UTF_8));
            return Base64.getEncoder().encodeToString(signer.sign());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    @GetMapping("/signing-key")
    Map<?,?> publicKey() {
        return Map.of("publicKey",Base64.getEncoder().encodeToString(key.getPublic().getEncoded()));
    }

    record Model(String id,String name,int version,String processor,double accuracy,double latency,
                 double energy,String sha256) {}

    @PostMapping("/models")
    @Transactional
    Model upload(@RequestParam String name,@RequestParam int version,@RequestParam String processor,
            @RequestParam double accuracy,@RequestParam double latency,@RequestParam double energy,
            @RequestParam MultipartFile file,@RequestAttribute String actor) throws IOException,GeneralSecurityException {
        identifier(name); identifier(processor);
        require(version>=1 && accuracy>=0 && accuracy<=1 && latency>0 && energy>=0 &&
                Double.isFinite(latency+energy),"Invalid profile");
        require(!file.isEmpty() && file.getOriginalFilename() != null &&
                file.getOriginalFilename().matches("(?i).+\\.(onnx|hef|engine|bin|tflite)"),"Unsupported model type");
        byte[] bytes = file.getBytes();
        String sha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        var model = new Model(uuid(),name,version,processor,accuracy,latency,energy,sha);
        db.update("insert into variant values (?,?,?,?,?,?)",model.id(),name,version,processor,
            registry.json().writeValueAsString(model),bytes);
        registry.audit(actor,"Registered "+model.id()+" "+name+" v"+version);
        return model;
    }

    @GetMapping("/models")
    List<Model> models() {
        return db.query("select metadata from variant order by name,revision desc",
            (r,i) -> registry.json().readValue(r.getString(1),Model.class));
    }

    private Model model(String id) {
        return db.query("select metadata from variant where id=?",
            (r,i) -> registry.json().readValue(r.getString(1),Model.class),id)
            .stream().findFirst().orElseThrow(() -> new Failure(404,"Unknown model"));
    }

    @GetMapping(value="/models/{id}/artifact",produces="application/octet-stream")
    Resource artifact(@PathVariable String id) {
        model(id);
        return new ByteArrayResource(db.queryForObject("select artifact from variant where id=?",byte[].class,id));
    }

    record Request(String modelId,List<String> devices) {}
    record Deployment(String id,String modelId,List<String> devices,String status,int progress,long ts) {}

    private Deployment deployment(String id) {
        var row = db.queryForMap("select * from deployment where id=?",id);
        var devices = db.queryForList("select device from deployment_target where rollout=? order by stage",String.class,id);
        int done = db.queryForObject("select count(*) from deployment_target where rollout=? and state='healthy'",Integer.class,id);
        return new Deployment(id,(String)row.get("model_id"),devices,(String)row.get("status"),
            100*done/devices.size(),(long)row.get("ts"));
    }

    @GetMapping("/deployments")
    List<Deployment> deployments() {
        return db.queryForList("select id from deployment order by ts desc limit 100",String.class)
            .stream().map(this::deployment).toList();
    }

    @PostMapping("/deployments")
    @Transactional
    Deployment start(@RequestBody Request request,@RequestAttribute String actor) {
        var model = model(request.modelId());
        var devices = request.devices();
        require(devices != null && !devices.isEmpty() && devices.size()<=100 &&
            devices.size()==new HashSet<>(devices).size(),"Choose 1–100 distinct devices");
        String id = uuid();
        db.update("insert into deployment values (?,?,'CANARY',?,?)",id,model.id(),now(),now());
        for (String device : devices.stream().sorted().toList()) {
            var info = registry.device(device);
            require(((List<?>)info.get("processors")).contains(model.processor()),"Incompatible processor on "+device);
            db.queryForObject("select id from device where id=? for update",String.class,device);
            require(db.queryForObject("""
                select count(*) from deployment_target t join deployment d on t.rollout=d.id
                where t.device=? and d.status in ('CANARY','RUNNING','ROLLING_BACK')
                """,Integer.class,device)==0,"Device already deploying");
            int stage = devices.indexOf(device);
            db.update("insert into deployment_target values (?,?,?,?)",id,device,stage,stage==0?"install":"waiting");
        }
        registry.audit(actor,"Started "+id+" model "+model.id());
        return deployment(id);
    }

    private void transition(String id,String status) {
        db.update("update deployment set status=?,changed=? where id=?",status,now(),id);
        registry.audit("rollout",id+" "+status);
    }

    @PostMapping("/deployments/{id}/rollback")
    @Transactional
    Deployment undo(@PathVariable String id,@RequestAttribute String actor) {
        var states = db.queryForList("select status from deployment where id=? for update",String.class,id);
        require(!states.isEmpty() && Set.of("CANARY","RUNNING","HEALTHY").contains(states.getFirst()),"Cannot rollback");
        require(db.queryForObject("""
            select count(*) from deployment_target t join deployment_target o on o.device=t.device
            join deployment d on t.rollout=d.id join deployment n on o.rollout=n.id
            where t.rollout=? and n.ts>d.ts and n.status<>'ROLLED_BACK'
            """,Integer.class,id)==0,"A newer deployment exists");
        registry.audit(actor,"Requested rollback "+id);
        rollback(id);
        return deployment(id);
    }

    private void rollback(String id) {
        db.update("update deployment_target set state='rollback' where rollout=? and state in ('install','healthy')",id);
        transition(id,"ROLLING_BACK");
    }

    @Scheduled(fixedDelay=5000)
    @Transactional
    public void timeouts() {
        for (String id:db.queryForList("""
            select id from deployment where status in ('CANARY','RUNNING') and changed<? for update
            """,String.class,now()-120000)) rollback(id);
    }

    // The deployment row serializes simultaneous receipts from different targets.
    private void accept(String device,Registry.Receipt receipt) {
        String id = receipt.id();
        var states = db.queryForList("select status from deployment where id=? for update",String.class,id);
        if (states.isEmpty()) return;
        String status = states.getFirst();
        String expected = status.equals("ROLLING_BACK") ? "rollback" : "install";
        if (!expected.equals(receipt.type())) return;
        int changed = db.update("update deployment_target set state=? where device=? and rollout=? and state=?",
            expected.equals("rollback")?"rolled_back":"healthy",device,id,expected);
        if (changed == 0) return; // stale, duplicate or waiting target
        registry.audit(device,id+" "+expected+" health="+receipt.healthy());
        if (!receipt.healthy() && expected.equals("install")) {
            rollback(id);
            return;
        }
        if (!receipt.healthy()) {
            db.update("update deployment_target set state='rollback' where device=? and rollout=?",device,id);
            return;
        }
        if (status.equals("CANARY") &&
            db.update("update deployment_target set state='install' where rollout=? and state='waiting'",id)>0)
            transition(id,"RUNNING");
        if (db.queryForObject("select count(*) from deployment_target where rollout=? and state=?",
                Integer.class,id,expected)==0)
            transition(id,expected.equals("rollback")?"ROLLED_BACK":"HEALTHY");
    }

    List<?> commands(String device,Registry.Receipt receipt) {
        if (receipt != null) accept(device,receipt);
        return db.query("""
            select t.rollout,t.state,d.model_id from deployment_target t join deployment d on d.id=t.rollout
            where t.device=? and t.state in ('install','rollback')
            """,(r,i) -> {
            String id = r.getString(1), type = r.getString(2);
            var model = model(r.getString(3));
            String payload = String.join("\n",id,type,model.id(),model.name(),""+model.version(),
                model.processor(),model.sha256(),device);
            return Map.of("id",id,"type",type,"modelId",model.id(),"name",model.name(),"version",model.version(),
                "processor",model.processor(),"sha256",model.sha256(),"signature",sign(payload));
        },device);
    }
}
