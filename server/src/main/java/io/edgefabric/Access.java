package io.edgefabric;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.*;
import com.nimbusds.jwt.*;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import static io.edgefabric.Checks.*;

@Component
class Access extends OncePerRequestFilter {
    private final String simulator;
    private final JdbcTemplate db;
    private final byte[] key = new byte[32];
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);
    private final Map<String,Integer> attempts = new ConcurrentHashMap<>();
    private long window;

    Access(JdbcTemplate db, @Value("${EF_ADMIN_PASSWORD:}") String password,
           @Value("${EF_DEVICE_TOKEN:}") String simulator) {
        this.db = db;
        this.simulator = simulator;
        require(simulator.isEmpty() || simulator.length() >= 24, "EF_DEVICE_TOKEN too short");
        new SecureRandom().nextBytes(key);
        if (db.queryForObject("select count(*) from app_user", Integer.class) == 0)
            add(new User("admin", password, "ADMIN"));
    }

    record User(String username, String password, String role) {}

    void add(User user) {
        identifier(user.username());
        require(user.password() != null && !user.password().isBlank() && user.password().length() >= 12
                && user.password().getBytes(StandardCharsets.UTF_8).length <= 72,
                "Set a password with at least 12 characters, at most 72 bytes (EF_ADMIN_PASSWORD for bootstrap)");
        require(user.role() != null && Set.of("ADMIN","OPERATOR","VIEWER").contains(user.role()), "Invalid role");
        db.update("insert into app_user values(?,?,?)", user.username(), encoder.encode(user.password()), user.role());
    }

    Map<String,String> login(User user) throws JOSEException {
        var rows = db.queryForList("select * from app_user where username=?", user.username());
        if (rows.isEmpty() || user.password() == null ||
            !encoder.matches(user.password(),(String) rows.getFirst().get("password_hash")))
            throw new Failure(401,"Login failed");
        var role = (String) rows.getFirst().get("user_role");
        var claims = new JWTClaimsSet.Builder().subject(user.username()).claim("role",role)
            .expirationTime(Date.from(Instant.now().plusSeconds(3600))).build();
        var token = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256),claims);
        token.sign(new MACSigner(key));
        return Map.of("token",token.serialize(),"username",user.username(),"role",role);
    }

    private synchronized boolean allowed(String origin, boolean login) {
        long minute = now() / 60000;
        if (minute != window) { window = minute; attempts.clear(); }
        return attempts.merge(origin + login,1,Integer::sum) <= (login ? 20 : 3000);
    }

    private String authenticate(HttpServletRequest req, String path, boolean get) {
        var header = req.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) return null;
        String token = header.substring(7);
        if (!simulator.isEmpty() && MessageDigest.isEqual(simulator.getBytes(StandardCharsets.UTF_8),
                                                          token.getBytes(StandardCharsets.UTF_8))) {
            req.setAttribute("actor","device");
            return "DEVICE";
        }
        try {
            var jwt = SignedJWT.parse(token);
            if (!JWSAlgorithm.HS256.equals(jwt.getHeader().getAlgorithm()) || !jwt.verify(new MACVerifier(key)))
                return null;
            var claims = jwt.getJWTClaimsSet();
            if (!claims.getExpirationTime().after(new Date())) return null;
            req.setAttribute("actor", claims.getSubject());
            long remaining = claims.getExpirationTime().getTime() - now();
            req.setAttribute("ttl", Math.max(1L,remaining));
            return claims.getStringClaim("role");
        } catch (java.text.ParseException | JOSEException e) {
            return null;
        }
    }

    private boolean permitted(String role, String path, boolean get) {
        if (role.equals("DEVICE"))
            return (get && (path.equals("/signing-key") || path.matches("/models/[a-f0-9-]+/artifact")))
                || (!get && path.equals("/metrics"));
        if (!get && path.equals("/metrics")) return false;
        if (role.equals("ADMIN")) return true;
        if (path.matches("/(users|audit)(/.*)?") || path.endsWith("/certificate") ||
            (!get && path.equals("/devices"))) return false;
        return get || role.equals("OPERATOR");
    }

    @Override protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res,
                                            FilterChain chain) throws IOException, ServletException {
        String path = req.getRequestURI();
        boolean get = req.getMethod().equals("GET");
        if (!path.matches("/api/v1/[a-zA-Z0-9_./-]+") || path.contains("//") || path.contains("..")
            || (!get && !req.getMethod().equals("POST"))) {
            error(res,404,"Unknown path"); return;
        }
        path = path.substring("/api/v1".length());
        boolean login = !get && path.equals("/auth");
        if (!allowed(req.getRemoteAddr(),login)) { error(res,429,"Rate limit"); return; }
        if (!(get && path.equals("/health")) && !login) {
            String role = authenticate(req,path,get);
            if (role == null) { error(res,401,"Authentication required"); return; }
            if (!permitted(role,path,get)) { error(res,403,"Forbidden"); return; }
        }
        chain.doFilter(req,res);
    }

    private void error(HttpServletResponse res,int status,String message) throws IOException {
        res.setStatus(status);
        res.setContentType("application/json");
        res.getWriter().print("{\"message\":\"" + message + "\"}");
    }
}
