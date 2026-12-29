package io.edgefabric;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.*;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
    "spring.datasource.url=${EF_TEST_URL:jdbc:h2:mem:tests;MODE=PostgreSQL;DB_CLOSE_DELAY=-1}",
    "spring.datasource.username=${EF_TEST_USER:sa}",
    "spring.datasource.password=${EF_TEST_PASSWORD:}",
    "spring.flyway.locations=${EF_TEST_MIGRATIONS:classpath:db/migration}",
    "EF_WEBHOOK="
})
class ControlPlaneTest {
    @LocalServerPort int port;
    @Autowired ObjectMapper json;
    @Autowired Rollout rollout;
    @Autowired Telemetry telemetry;
    @Autowired Registry registry;
    private final HttpClient http = HttpClient.newHttpClient();
    private static final String password = UUID.randomUUID().toString();
    private static final String deviceToken = UUID.randomUUID().toString();

    @org.springframework.test.context.DynamicPropertySource
    static void credentials(org.springframework.test.context.DynamicPropertyRegistry props) {
        props.add("EF_ADMIN_PASSWORD",() -> password);
        props.add("EF_DEVICE_TOKEN",() -> deviceToken);
    }

    private HttpRequest.Builder request(String path, String token) {
        var uri = URI.create("http://127.0.0.1:"+port+"/api/v1/"+path);
        var builder = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(30));
        return token == null ? builder : builder.header("Authorization","Bearer "+token);
    }

    private JsonNode call(String path,String token,Object body,int expected) throws Exception {
        var req = request(path,token);
        if (body != null) req.header("Content-Type","application/json")
            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
        var response = http.send(req.build(),HttpResponse.BodyHandlers.ofString());
        assertEquals(expected,response.statusCode(),path);
        return json.readTree(response.body());
    }

    private String session(String username) throws Exception {
        return call("auth",null,Map.of("username",username,"password",password),200).get("token").asString();
    }

    private Map<String,Object> sample(String device) {
        var body = new HashMap<String,Object>(Map.of("id",device,"name","Line A","board","Pi","processors",List.of("CPU"),
            "temperature",91,"decision","fallback","ts",System.currentTimeMillis()));
        body.putAll(Map.of("power",5,"utilization",70,"queue",1,"p50",10,"p95",20,"p99",25,"misses",0,"crashes",0));
        return body;
    }

    @Test
    void authAndMonitoring() throws Exception {
        call("devices",null,null,401);
        String admin = session("admin");
        call("users",admin,Map.of("username","reader","password",password,"role","VIEWER"),200);
        String reader = session("reader");
        call("users",reader,null,403);
        call("devices",reader,Map.of(),403);
        call("audit",deviceToken,null,403);
        call("metrics",admin,sample("pi"),403);
        var s = sample("pi");
        call("metrics",deviceToken,s,200);
        call("metrics",deviceToken,s,200);
        assertEquals(1,call("metrics?device=pi",reader,null,200).size());
        assertTrue(call("alerts",reader,null,200).toString().contains("overheating"));
        var result = call("benchmarks",admin,Map.of("device","pi"),200);
        assertEquals(1,result.get("samples").asInt());
        assertTrue(call("openapi",reader,null,200).get("paths").has("/api/v1/devices"));
        call("devices/pi/certificate",reader,Map.of("sha256","revoked"),403);
        call("devices/pi/certificate",admin,Map.of("sha256","revoked"),200);
        call("metrics",deviceToken,s,403);
        assertTrue(call("audit",admin,null,200).toString().contains("revoked"));
    }

    @Test
    void failedCanaryRollsBackWithoutTouchingSecondDevice() throws Exception {
        var file = new org.springframework.mock.web.MockMultipartFile("file","broken.onnx",
            "application/octet-stream",new byte[]{1,2,3,4});
        var model = rollout.upload("zone",1,"CPU",0.8,3,2,file,"admin");
        var download = http.send(request("models/"+model.id()+"/artifact",deviceToken)
            .header("Range","bytes=2-").build(),HttpResponse.BodyHandlers.ofByteArray());
        assertEquals(206,download.statusCode());
        assertArrayEquals(new byte[]{3,4},download.body());
        call("metrics",deviceToken,sample("canary"),200);
        call("metrics",deviceToken,sample("second"),200);
        var d = rollout.start(new Rollout.Request(model.id(),List.of("canary","second")),"admin");
        assertEquals("CANARY",d.status());
        var s = sample("canary");
        assertTrue(call("metrics",deviceToken,sample("second"),200).get("commands").isEmpty());
        var cmd = call("metrics",deviceToken,s,200).get("commands").get(0);
        assertEquals("install",cmd.get("type").asString());
        assertFalse(cmd.get("signature").asString().isBlank());
        s.put("receipt",new Registry.Receipt(d.id(),"install",false));
        var undo = call("metrics",deviceToken,s,200).get("commands").get(0);
        assertEquals("rollback",undo.get("type").asString());
        s.put("receipt",new Registry.Receipt(d.id(),"rollback",true));
        call("metrics",deviceToken,s,200);
        assertEquals("ROLLED_BACK",rollout.deployments().getFirst().status());
        assertTrue(call("metrics",deviceToken,sample("second"),200).get("commands").isEmpty());
    }
}
