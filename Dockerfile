ARG SCO_IMAGE=containers.intersystems.com/intersystems/supplychainorchestrator-community:2026.1-1.7.3
FROM ${SCO_IMAGE}

USER root
RUN mkdir -p /opt/openorders && chown irisowner:irisowner /opt/openorders
USER irisowner
WORKDIR /opt/openorders

# 1. Contest dataset, pinned to a commit and checksum-verified (kept out of the repo on purpose).
COPY --chown=irisowner:irisowner docker/fetch-dataset.sh docker/dataset.sha256 docker/
RUN ./docker/fetch-dataset.sh /opt/openorders/dataset

# 2. Application code, then configure the instance and load everything at build time.
COPY --chown=irisowner:irisowner . .
RUN iris start IRIS \
 && iris session IRIS -U %SYS < docker/iris.script \
 && iris stop IRIS quietly
