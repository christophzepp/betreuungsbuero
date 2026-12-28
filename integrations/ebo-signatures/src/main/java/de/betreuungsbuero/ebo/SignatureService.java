package de.betreuungsbuero.ebo;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.*;
import eu.europa.esig.dss.model.InMemoryDocument;
import eu.europa.esig.dss.validation.SignedDocumentValidator;
import eu.europa.esig.dss.spi.validation.CommonCertificateVerifier;
import eu.europa.esig.dss.cades.validation.CMSDocumentValidator;
import eu.europa.esig.dss.pades.validation.PDFDocumentValidator;
import org.bouncycastle.cms.CMSSignedData;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.security.*;

/** Lokale DSS-Diagnose. Keine Vertrauensliste und keine Netzabfragen. */
public final class SignatureService {
    static final ObjectMapper json=new ObjectMapper();
    static final Semaphore permit=new Semaphore(1);
    static final int MAX=200_000_000;
    static String digest(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }
    static Map<String,Object> inspect(byte[] data, byte[] cms) throws Exception {
        boolean detached=cms.length!=0;
        var document=new InMemoryDocument(data,detached?"document.bin":"document.pdf");
        SignedDocumentValidator validator;
        if(detached) {
            if(new CMSSignedData(cms).getSignedContent()!=null)throw new IOException();
            validator=new CMSDocumentValidator(new InMemoryDocument(cms,"document.p7s"));
            validator.setDetachedContents(List.of(document));
        } else {
            validator=new PDFDocumentValidator(document);
        }
        var verifier=new CommonCertificateVerifier(true);
        verifier.setAIASource(null);
        verifier.setCrlSource(null);
        verifier.setOcspSource(null);
        verifier.setCheckRevocationForUntrustedChains(false);
        validator.setCertificateVerifier(verifier);
        var results=new ArrayList<Map<String,Object>>();
        var response=new LinkedHashMap<String,Object>();
        response.put("mode","offline");
        response.put("qesVerified",false);
        response.put("sha256",digest(data));
        response.put("signatureHash",detached?digest(cms):"");
        response.put("signatures",results);
        if(validator.getSignatures().isEmpty())return response;
        var reports=validator.validateDocument();
        var report=reports.getSimpleReport();
        var diagnosis=reports.getDiagnosticData();
        response.put("report",reports.getXmlSimpleReport());
        for(var id:report.getSignatureIdList()) {
            var item=new LinkedHashMap<String,Object>();
            item.put("format",report.getSignatureFormat(id));
            item.put("indication",report.getIndication(id));
            item.put("detail",report.getSubIndication(id));
            item.put("integrity",diagnosis.isBLevelTechnicallyValid(id));
            item.put("signingTime",report.getSigningTime(id));
            var certId=diagnosis.getSigningCertificateId(id);
            if(certId!=null) {
                var cert=diagnosis.getUsedCertificateByIdNullSafe(certId);
                if(cert!=null) {
                    item.put("serial",cert.getSerialNumber());
                    item.put("subject",cert.getCommonName());
                }
            }
            results.add(item);
        }
        return response;
    }
    static void send(HttpExchange e,int status,Object value) throws IOException {
        var b=json.writeValueAsBytes(value);
        if(b.length>2_000_000){status=413;b="{}".getBytes(StandardCharsets.US_ASCII);}
        e.getResponseHeaders().set("Content-Type","application/json");
        e.getResponseHeaders().set("Cache-Control","no-store");
        e.sendResponseHeaders(status,b.length);e.getResponseBody().write(b);
    }
    static void run(HttpExchange e, byte[] token) throws IOException {
        try(e) {
            if(!e.getRequestURI().toString().equals("/inspect")||!"POST".equals(e.getRequestMethod())){send(e,404,Map.of());return;}
            var h=e.getRequestHeaders();
            String auth=h.getFirst("Authorization");
            if(auth==null||!MessageDigest.isEqual(token,auth.getBytes(StandardCharsets.US_ASCII))){send(e,401,Map.of());return;}
            if(!permit.tryAcquire()){send(e,503,Map.of());return;}
            try{
                int length=Integer.parseInt(h.getFirst("Content-Length"));
                int size=Integer.parseInt(h.getFirst("X-Document-Bytes"));
                if(size<1||size>length||length>MAX||length-size>16_777_216){send(e,413,Map.of());return;}
                var in=e.getRequestBody();
                byte[] doc=in.readNBytes(size),cms=in.readNBytes(length-size);
                if(doc.length!=size||cms.length!=length-size||in.read()!=-1)throw new IOException();
                send(e,200,inspect(doc,cms));
            }catch(Exception invalid){
                if(e.getResponseCode()==-1)send(e,422,Map.of("error","invalid"));
            }finally{permit.release();}
        }
    }
    public static void main(String[] args) throws Exception {
        if(args.length>0&&"test".equals(args[0])){
            var r=inspect(Files.readAllBytes(Path.of(args[1])),args.length>2?Files.readAllBytes(Path.of(args[2])):new byte[0]);
            System.out.println(json.writeValueAsString(r));return;
        }
        var secret=Files.readString(Path.of(System.getenv("EBO_DSS_TOKEN_FILE"))).trim();
        if(!secret.matches("[A-Za-z0-9._~+/-]{32,256}={0,2}"))throw new IOException();
        var token=("Bearer "+secret).getBytes(StandardCharsets.US_ASCII);
        var server=HttpServer.create(new InetSocketAddress(System.getenv().getOrDefault("EBO_DSS_BIND","127.0.0.1"),8092),8);
        server.setExecutor(Executors.newFixedThreadPool(3));
        server.createContext("/inspect",e->run(e,token));
        server.createContext("/health",e->{try(e){send(e,200,Map.of("mode","offline","qesVerified",false));}});
        server.start();
    }
}
