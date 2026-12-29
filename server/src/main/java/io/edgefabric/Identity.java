package io.edgefabric;

import com.nimbusds.jose.JOSEException;
import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class Identity {
    private final Access access;
    private final Registry registry;
    Identity(Access access, Registry registry) {
        this.access = access;
        this.registry = registry;
    }

    @PostMapping("/auth")
    Map<String,String> login(@RequestBody Access.User user) throws JOSEException {
        return access.login(user);
    }

    @Transactional
    @PostMapping("/users")
    Map<String,String> add(@RequestBody Access.User user,@RequestAttribute String actor) {
        access.add(user);
        registry.audit(actor,"Added " + user.username() + " as " + user.role());
        return Map.of("username",user.username(),"role",user.role());
    }

    @GetMapping("/users")
    List<?> users() {
        return registry.db().query("select username,user_role from app_user order by username",
            (r,i) -> Map.of("username",r.getString(1),"role",r.getString(2)));
    }

    @GetMapping("/audit")
    List<?> history() {
        return registry.db().query("select ts,actor,action from audit_log order by id desc limit 500",
            (r,i) -> Map.of("ts",r.getLong(1),"actor",r.getString(2),"action",r.getString(3)));
    }
}
