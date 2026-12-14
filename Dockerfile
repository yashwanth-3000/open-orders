ARG SCO_IMAGE=containers.intersystems.com/intersystems/supplychainorchestrator-community:2026.1-1.7.3
FROM ${SCO_IMAGE}

USER root
RUN mkdir -p /opt/openorders && chown irisowner:irisowner /opt/openorders
USER irisowner
WORKDIR /opt/openorders

# 1. Contest dataset, pinned to a commit and checksum-verified (kept out of the repo on purpose).
COPY --chown=irisowner:irisowner docker/fetch-dataset.sh docker/dataset.sha256 docker/
RUN ./docker/fetch-dataset.sh /opt/openorders/dataset

# 2. Python packages for the printable call sheet, added to SCO's embedded Python. fpdf2 uses the
#    Pillow and defusedxml that already ship with the image, so nothing of SCO's is replaced.
COPY --chown=irisowner:irisowner docker/requirements.txt docker/
RUN python3 -m pip install --no-cache-dir --require-hashes --no-deps --only-binary=:all: \
        --target /usr/irissys/mgr/python -r docker/requirements.txt

# 3. Application code, then configure the instance and load everything at build time.
COPY --chown=irisowner:irisowner . .
RUN iris start IRIS \
 && iris session IRIS -U %SYS < docker/iris.script \
 && iris stop IRIS quietly
