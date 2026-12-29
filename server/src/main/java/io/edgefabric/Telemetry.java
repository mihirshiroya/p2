package io.edgefabric;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.CopyOnWriteArraySet;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import static io.edgefabric.Checks.*;
import static io.edgefabric.Registry.*;

@RestController
@RequestMapping("/api/v1")
class Telemetry {
    private final Registry registry;
    private final JdbcTemplate db;
    private final Rollout rollout;
    private final Set<SseEmitter> subscribers = new CopyOnWriteArraySet<>();
    private final HttpClient client = HttpClient.newHttpClient();
    private final String webhook;

    Telemetry(Registry registry, Rollout rollout, @Value("${EF_WEBHOOK:}") String webhook) {
        this.registry = registry;
        this.db = registry.db();
        this.rollout = rollout;
        this.webhook = webhook;
        require(webhook.isEmpty() || URI.create(webhook).getScheme().equals("https"),"HTTPS webhook required");
    }

    @GetMapping("/devices")
    List<?> devices() {
        return db.query("select * from device order by id", (r,i) ->
            registry.snapshot(r.getString("latest"),r.getLong("last_seen"),r.getString("fault")));
    }

    @GetMapping("/devices/{id}/capabilities")
    Map<?,?> capabilities(@PathVariable String id) {
        return Map.of("processors",registry.device(id).get("processors"));
    }

    record Enrollment(String id, String name, String board) {}
    @PostMapping("/devices")
    @Transactional
    Enrollment enroll(@RequestBody Enrollment e,@RequestAttribute String actor) {
        var sample = new Sample(e.id(),e.name(),e.board(),List.of(),0,0,0,0,0,0,0,0,0,"Awaiting telemetry",1,null);
        db.update("insert into device (id,last_seen,latest) values (?,0,?)",e.id(),registry.json().writeValueAsString(sample));
        registry.audit(actor,"Enrolled "+e.id());
        return e;
    }

    @PostMapping("/devices/{id}/certificate")
    @Transactional
    Map<?,?> pin(@PathVariable String id,@RequestBody Map<String,String> body,@RequestAttribute String actor) {
        String fingerprint = body.get("sha256");
        require(fingerprint != null && fingerprint.matches("[0-9a-f]{64}|revoked"),"Expected SHA-256 or revoked");
        require(db.update("update device set cert_sha256=? where id=?",fingerprint,id)==1,"Unknown device");
        registry.audit(actor,"Certificate "+id+" "+fingerprint);
        return body;
    }

    @PostMapping("/devices/{id}/fault")
    @Transactional
    Map<?,?> fault(@PathVariable String id,@RequestBody Map<String,String> body,@RequestAttribute String actor) {
        String fault = body.get("fault");
        require(fault != null && Set.of("normal","heat","load","crash","offline").contains(fault),"Invalid fault");
        require(db.update("update device set fault=? where id=?",fault,id)==1,"Unknown device");
        registry.audit(actor,"Set "+id+" to "+fault);
        return body;
    }

    @GetMapping("/metrics")
    List<Sample> metrics(@RequestParam String device, @RequestParam(defaultValue="1") int stride) {
        require(stride>=1 && stride<=60,"Invalid stride");
        var rows = db.query("select payload from metric where device=? order by ts desc limit ?",
            (r,i) -> registry.json().readValue(r.getString(1),Sample.class),device,120*stride);
        var result = new ArrayList<Sample>();
        for (int i=0;i<rows.size();i+=stride) result.addFirst(rows.get(i));
        return result;
    }

    @GetMapping(value="/stream",produces="text/event-stream")
    SseEmitter stream(@RequestAttribute long ttl) throws IOException {
        var subscriber = new SseEmitter(Math.min(ttl,600000L));
        subscriber.onCompletion(() -> subscribers.remove(subscriber));
        subscriber.onTimeout(() -> subscribers.remove(subscriber));
        subscriber.send(SseEmitter.event().comment("connected"));
        subscribers.add(subscriber);
        return subscriber;
    }

    private void publish(String id) {
        var snapshot = registry.device(id);
        for (var subscriber:subscribers) {
            try { subscriber.send(snapshot); }
            catch (IOException | IllegalStateException ex) { subscribers.remove(subscriber); }
        }
    }

    @PostMapping("/metrics")
    @Transactional
    Map<?,?> receive(@RequestBody Sample sample) { return ingest(sample,null); }

    @Transactional
    public Map<?,?> ingest(Sample s,String fingerprint) {
        String payload = registry.json().writeValueAsString(s);
        var rows = db.queryForList("select * from device where id=? for update",s.id());
        String fault = "normal";
        boolean fresh = true;
        if (rows.isEmpty()) {
            if (fingerprint != null) throw new Failure(403,"Enrol and pin certificate first");
            db.update("insert into device (id,last_seen,latest) values (?,?,?)",s.id(),now(),payload);
            registry.audit("simulator","Enrolled "+s.id());
        } else {
            var row = rows.getFirst();
            if (!Objects.equals(row.get("cert_sha256"),fingerprint)) throw new Failure(403,"Certificate mismatch");
            fault = (String) row.get("fault");
            fresh = registry.json().readValue((String)row.get("latest"),Sample.class).ts() < s.ts();
            if (fresh) db.update("update device set last_seen=?,latest=? where id=?",now(),payload,s.id());
        }
        if (db.queryForObject("select count(*) from metric where device=? and ts=?",Integer.class,s.id(),s.ts())==0)
            db.update("insert into metric values (?,?,?)",s.id(),s.ts(),payload);
        if (fresh) {
            alert(s.id(),"offline",false);
            alert(s.id(),"overheating",s.temperature()>=80);
            alert(s.id(),"deadline misses",s.misses()>0);
            alert(s.id(),"crash loop",s.crashes()>=3);
            publish(s.id());
        }
        return Map.of("fault",fault,"commands",rollout.commands(s.id(),s.receipt()));
    }

    @Scheduled(fixedDelay=2000)
    @Transactional
    public void checkOffline() {
        for (String id : db.queryForList("select id from device where last_seen<? order by id for update",String.class,now()-8000))
            if (alert(id,"offline",true)) publish(id);
    }

    private boolean alert(String device,String type,boolean active) {
        var existing = db.queryForList("select id from alert where device=? and kind=? and active",String.class,device,type);
        if (!existing.isEmpty()) {
            if (!active) db.update("update alert set active=false where id=?",existing.getFirst());
            return false;
        }
        if (!active) return false;
        String message = device+" · "+type;
        db.update("insert into alert values (?,?,?,?,?,true)",uuid(),device,now(),type,message);
        if (!webhook.isBlank())
            client.sendAsync(HttpRequest.newBuilder(URI.create(webhook)).timeout(Duration.ofSeconds(5))
                .header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(
                    registry.json().writeValueAsString(Map.of("device",device,"message",message))))
                .build(),HttpResponse.BodyHandlers.discarding());
        return true;
    }

    @GetMapping("/alerts")
    List<?> alerts() {
        return db.query("select * from alert order by active desc,ts desc limit 500", (r,i) ->
            Map.of("id",r.getString(1),"device",r.getString(2),"ts",r.getLong(3),"type",r.getString(4),
                   "message",r.getString(5),"active",r.getBoolean(6)));
    }

    @GetMapping("/alert-rules")
    Map<?,?> rules() {
        return Map.of("temperature",80,"offlineSeconds",8,"misses",1,"crashes",3);
    }
}
