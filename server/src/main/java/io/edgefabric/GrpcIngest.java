package io.edgefabric;

import edgefabric.Control;
import edgefabric.IngestGrpc;
import io.grpc.*;
import io.grpc.netty.shaded.io.grpc.netty.GrpcSslContexts;
import io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder;
import io.grpc.netty.shaded.io.netty.handler.ssl.ClientAuth;
import io.grpc.stub.StreamObserver;
import jakarta.annotation.PreDestroy;
import java.io.File;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
@ConditionalOnProperty(name="EF_GRPC_CERT")
class GrpcIngest extends IngestGrpc.IngestImplBase {
    private static final Context.Key<String> PEER = Context.key("certificate");
    private final Telemetry telemetry;
    private final ObjectMapper mapper;
    private final Server server;

    GrpcIngest(Telemetry telemetry, ObjectMapper mapper,
               @Value("${EF_GRPC_CERT}") File cert, @Value("${EF_GRPC_KEY}") File key,
               @Value("${EF_GRPC_CA}") File ca, @Value("${EF_GRPC_PORT:9090}") int port) throws IOException {
        this.telemetry = telemetry;
        this.mapper = mapper;
        var ssl = GrpcSslContexts.forServer(cert,key).trustManager(ca).clientAuth(ClientAuth.REQUIRE).build();
        server = NettyServerBuilder.forPort(port).sslContext(ssl).intercept(new PeerIdentity())
            .maxInboundMessageSize(65536).addService(this).build().start();
    }

    @PreDestroy
    void close() { server.shutdownNow(); }

    private static class PeerIdentity implements ServerInterceptor {
        @Override public <Q,R> ServerCall.Listener<Q> interceptCall(ServerCall<Q,R> call,
                Metadata metadata,ServerCallHandler<Q,R> next) {
            var session = Objects.requireNonNull(call.getAttributes().get(Grpc.TRANSPORT_ATTR_SSL_SESSION));
            try {
                var cert = session.getPeerCertificates()[0].getEncoded();
                String fingerprint = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cert));
                return Contexts.interceptCall(Context.current().withValue(PEER,fingerprint),call,metadata,next);
            } catch (GeneralSecurityException | javax.net.ssl.SSLPeerUnverifiedException e) {
                call.close(Status.UNAUTHENTICATED,new Metadata());
                return new ServerCall.Listener<>() {};
            }
        }
    }

    @Override public StreamObserver<edgefabric.Telemetry> stream(StreamObserver<Control> out) {
        String peer = Objects.requireNonNull(PEER.get());
        return new StreamObserver<>() {
            boolean closed;
            @Override public void onNext(edgefabric.Telemetry t) {
                if (closed) return;
                try {
                    var receipt = t.getReceiptJson().isBlank()?null:
                        mapper.readValue(t.getReceiptJson(),Registry.Receipt.class);
                    var sample = new Registry.Sample(t.getId(),t.getName(),t.getBoard(),t.getProcessorsList(),
                        t.getTemperature(),t.getPower(),t.getUtilization(),t.getQueue(),t.getP50(),t.getP95(),
                        t.getP99(),t.getMisses(),t.getCrashes(),t.getDecision(),t.getTs(),receipt);
                    var reply = telemetry.ingest(sample,peer);
                    out.onNext(Control.newBuilder().setJson(mapper.writeValueAsString(reply)).build());
                } catch (RuntimeException error) {
                    closed = true;
                    out.onError((error instanceof Checks.Failure failure && failure.code==403 ?
                        Status.PERMISSION_DENIED:Status.INVALID_ARGUMENT).asRuntimeException());
                }
            }
            @Override public void onError(Throwable failure) { closed = true; }
            @Override public void onCompleted() { if (!closed) out.onCompleted(); }
        };
    }
}
