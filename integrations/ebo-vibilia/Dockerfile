# Nur mit dem von build-image.cjs erzeugten, gefilterten Kontext bauen.
ARG JAVA_BASE_IMAGE
FROM ${JAVA_BASE_IMAGE}

WORKDIR /opt/vibilia
COPY --chown=0:0 payload/app.jar ./app.jar
COPY --chown=0:0 payload/lib/ ./lib/
# Leeres Datenverzeichnis für die erstmalige Bereitstellung eines Volumes.
COPY --chown=10001:10001 payload/state/ /var/lib/

USER 10001:10001
# Der Aufrufer muss die vollständige Java-Argumentliste für seine Ausgabe liefern.
ENTRYPOINT ["java"]
