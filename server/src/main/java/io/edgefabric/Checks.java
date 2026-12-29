package io.edgefabric;

import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestControllerAdvice
class Checks {
    static class Failure extends RuntimeException {
        final int code;
        Failure(int code, String message) { super(message); this.code = code; }
    }

    @ExceptionHandler(Failure.class)
    ResponseEntity<?> failure(Failure exception) {
        return ResponseEntity.status(exception.code).body(Map.of("message",exception.getMessage()));
    }

    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<?> duplicate() {
        return ResponseEntity.status(409).body(Map.of("message","Already exists"));
    }

    static long now() { return System.currentTimeMillis(); }
    static String uuid() { return UUID.randomUUID().toString(); }
    static void require(boolean ok,String message) {
        if (!ok) throw new Failure(400,message);
    }

    static void identifier(String id) {
        require(id != null && id.matches("[A-Za-z0-9_.-]{1,64}") && !id.contains("..") && !id.equals("."),
            "Invalid identifier");
    }

    static void text(String value) {
        require(value != null && !value.isBlank() && value.length() <= 128, "Expected 1–128 characters");
    }
}
