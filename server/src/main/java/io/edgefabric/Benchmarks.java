package io.edgefabric;

import java.io.IOException;
import java.util.*;
import java.util.function.ToDoubleFunction;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import static io.edgefabric.Checks.*;
import static io.edgefabric.Registry.Sample;

@RestController
@RequestMapping("/api/v1")
class Benchmarks {
    private final Registry registry;
    private final Telemetry telemetry;
    Benchmarks(Registry registry,Telemetry telemetry) {
        this.registry = registry;
        this.telemetry = telemetry;
    }

    record Report(String id,String device,long ts,double p50,double p95,double p99,double power,
                  int samples,String method,long start,long end) {}

    @GetMapping("/benchmarks")
    List<Report> list() {
        return registry.db().query("select payload from benchmark_run order by ts desc limit 100",
            (r,i) -> registry.json().readValue(r.getString(1),Report.class));
    }

    @GetMapping("/benchmarks/{id}/report")
    Report report(@PathVariable String id) {
        return registry.db().query("select payload from benchmark_run where id=?",
            (r,i) -> registry.json().readValue(r.getString(1),Report.class),id).stream().findFirst()
            .orElseThrow(() -> new Failure(404,"Unknown benchmark"));
    }

    private double mean(List<Sample> samples,ToDoubleFunction<Sample> field) {
        return samples.stream().mapToDouble(field).average().orElseThrow();
    }

    @PostMapping("/benchmarks")
    @Transactional
    Report run(@RequestBody Map<String,String> body,@RequestAttribute String actor) {
        String device = body.get("device");
        var samples = telemetry.metrics(device,1);
        require(!samples.isEmpty(),"No recent samples");
        var report = new Report(uuid(),device,now(),mean(samples,Sample::p50),mean(samples,Sample::p95),
            mean(samples,Sample::p99),mean(samples,Sample::power),samples.size(),
            "Arithmetic means of device-reported window statistics",
            samples.getFirst().ts(),samples.getLast().ts());
        registry.db().update("insert into benchmark_run values (?,?,?,?)",report.id(),device,report.ts(),
            registry.json().writeValueAsString(report));
        registry.audit(actor,"Benchmarked "+device+" "+report.id());
        return report;
    }

    @PostMapping("/playground")
    Map<?,?> estimate(@RequestParam String device,@RequestParam MultipartFile file) throws IOException {
        require(file.getSize()<=5*1024*1024,"Maximum image size 5 MiB");
        try (var input = file.getInputStream()) {
            String magic = HexFormat.of().formatHex(input.readNBytes(8));
            require(magic.startsWith("ffd8ff") || magic.equals("89504e470d0a1a0a"),"Send a JPEG or PNG");
        }
        var history = telemetry.metrics(device,1);
        require(!history.isEmpty(),"No telemetry");
        var latest = history.getLast();
        var processors = latest.processors();
        require(!processors.isEmpty(),"No compatible processor");
        boolean degraded = latest.crashes()>0 || latest.temperature()>=80;
        return Map.of("processor",degraded?processors.getFirst():processors.getLast(),
            "variant",degraded?"compact":"standard","latency",latest.p95(),
            "decision","Estimate from latest p95 · "+latest.decision());
    }
}
