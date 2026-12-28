FROM maven:3.9.11-eclipse-temurin-21 AS builder
WORKDIR /build
COPY pom.xml build-lab.sh ./
COPY src/ src/
RUN sh build-lab.sh

FROM eclipse-temurin:21-jre-jammy
WORKDIR /opt/ebo-lab
COPY --from=builder /build/target/lab/classes/ ./classes/
COPY --from=builder /build/target/lab/lib/ ./lib/
USER 10001:10001
HEALTHCHECK --interval=30s --timeout=6s --start-period=45s --retries=3 CMD ["java","-Xmx32m","-XX:ActiveProcessorCount=1","-cp","classes:lib/*","de.betreuungsbuero.ebo.LabServer","healthcheck"]
ENTRYPOINT ["java","-Xms32m","-Xmx2560m","-XX:ActiveProcessorCount=2","-XX:+ExitOnOutOfMemoryError","-Duser.home=/tmp","-Djava.io.tmpdir=/tmp","-cp","classes:lib/*","de.betreuungsbuero.ebo.LabServer"]
