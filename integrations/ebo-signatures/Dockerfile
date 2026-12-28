FROM maven:3.9-eclipse-temurin-21 AS builder
WORKDIR /work
COPY pom.xml ./
COPY src/ ./src/
RUN mvn -B -ntp compile dependency:copy-dependencies -DincludeScope=runtime -DoutputDirectory=target/lib
FROM eclipse-temurin:21-jre-jammy
WORKDIR /opt/signatures
COPY --from=builder /work/target/classes/ ./classes/
COPY --from=builder /work/target/lib/ ./lib/
USER 10002:10002
ENTRYPOINT ["java","-Xmx1200m","-XX:ActiveProcessorCount=2","-XX:+ExitOnOutOfMemoryError","-Djava.io.tmpdir=/tmp","-Duser.home=/tmp","-Dpdfbox.fontcache=/tmp","-Dsun.net.httpserver.maxReqTime=100","-cp","classes:lib/*","de.betreuungsbuero.ebo.SignatureService"]
