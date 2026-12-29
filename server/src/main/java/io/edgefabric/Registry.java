package io.edgefabric;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import static io.edgefabric.Checks.*;

@Component
record Registry(JdbcTemplate db, ObjectMapper json) {
    void audit(String actor, String action) {
        db.update("insert into audit_log (ts,actor,action) values (?,?,?)",now(),actor,action);
    }

    record Receipt(String id, String type, boolean healthy) {}
    record Sample(String id, String name, String board, List<String> processors, double temperature,
                  double power, double utilization, int queue, double p50, double p95, double p99,
                  int misses, int crashes, String decision, long ts, Receipt receipt) {
        Sample {
            identifier(id); text(name); text(board);
            require(processors != null && processors.size() <= 32,"Invalid processors");
            processors.forEach(Checks::text);
            require(decision != null && decision.length() <= 500
                && temperature >= -273 && temperature <= 1000 && utilization >= 0 && utilization <= 100
                && power >= 0 && queue >= 0 && p50 >= 0 && p95 >= p50 && p99 >= p95 &&
                Double.isFinite(power + p99) && misses >= 0 && crashes >= 0,
                "Invalid telemetry");
            if (ts == 0) ts = now();
            require(ts > 0 && ts <= now()+30000,"Invalid timestamp");
        }
    }

    boolean online(long seen) { return now() - seen < 8000; }

    Map<String,Object> snapshot(String latest, long lastSeen, String fault) {
        var view = new LinkedHashMap<String,Object>();
        view.putAll(json.readValue(latest, Map.class));
        view.remove("receipt");
        view.put("online",online(lastSeen));
        view.put("fault",fault);
        return view;
    }

    Map<String,Object> device(String id) {
        return db.query("select * from device where id=?",
            (r,i) -> snapshot(r.getString("latest"),r.getLong("last_seen"),r.getString("fault")),id)
            .stream().findFirst().orElseThrow(() -> new Failure(404,"Unknown device"));
    }
}
