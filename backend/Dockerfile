FROM golang:1.27.5-bookworm@sha256:d545147393d9f53226bb60624f0f53a6173493c9d3eb456ec800e15b9152036e AS build

WORKDIR /src/backend
ENV CGO_ENABLED=1

# Disable vulnerable download retries until the APT security fix is installed.
RUN apt-get -o Acquire::Retries=0 update \
	&& apt-get -o Acquire::Retries=0 install -y --no-install-recommends apt libssl-dev \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' apt)" ge "2.6.2" \
	&& rm -rf /var/lib/apt/lists/*

COPY backend/go.mod backend/go.sum* ./
COPY third_party /src/third_party
RUN go mod download

COPY backend/cmd ./cmd
COPY backend/internal ./internal

RUN go build -o /out/aipermission ./cmd/aipermission

FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS verification-node

FROM build AS test

# Contributor-only verification dependencies; production does not inherit them.
COPY --from=verification-node /usr/local/bin/node /usr/local/bin/node
ARG TARGETARCH
RUN test "$TARGETARCH" = amd64 \
	&& apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates curl \
	&& curl --fail --location --silent --show-error --max-time 120 \
		-o /tmp/kubectl https://dl.k8s.io/release/v1.37.0/bin/linux/amd64/kubectl \
	&& echo '6129359f4e1f3848a5572ccb0b26cf28b8ca08cef38c95a765b2f64a2c961a2f  /tmp/kubectl' | sha256sum --check \
	&& install -m 755 /tmp/kubectl /usr/local/bin/kubectl \
	&& rm /tmp/kubectl \
	&& rm -rf /var/lib/apt/lists/*

FROM debian:bookworm-slim@sha256:88200866dfff7ea7f5cbcb6ec7c8a701889efe6fe859fe64d6990e4b07ea4171

WORKDIR /app

RUN apt-get -o Acquire::Retries=0 update \
	&& apt-get -o Acquire::Retries=0 install -y --no-install-recommends apt ca-certificates curl gnupg gosu libpam-modules libpam-modules-bin libpam-runtime libpam0g libpcre2-8-0 libssl3 libzstd1 zlib1g bsdutils libblkid1 libmount1 libsmartcols1 libuuid1 mount util-linux util-linux-extra libc-bin libc6 login passwd \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' apt)" ge "2.6.2" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libapt-pkg6.0)" ge "2.6.2" \
	&& install -d /usr/share/postgresql-common/pgdg \
	&& curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
		| gpg --dearmor -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.gpg \
	&& echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.gpg] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" \
		> /etc/apt/sources.list.d/pgdg.list \
	&& apt-get update \
	&& apt-get install -y --no-install-recommends postgresql-client-14 postgresql-client-15 postgresql-client-16 postgresql-client-17 postgresql-client-18 \
	&& apt-get purge -y --auto-remove curl gnupg \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libpcre2-8-0)" ge "10.42-1+deb12u2" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libpam-modules)" ge "1.5.2-6+deb12u3" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libpam-modules-bin)" ge "1.5.2-6+deb12u3" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libpam-runtime)" ge "1.5.2-6+deb12u3" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libpam0g)" ge "1.5.2-6+deb12u3" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libzstd1)" ge "1.5.4+dfsg2-5+deb12u1" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' zlib1g)" ge "1:1.2.13.dfsg-1+deb12u1" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' bsdutils)" ge "2.38.1-5+deb12u4" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libblkid1)" ge "2.38.1-5+deb12u4" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libmount1)" ge "2.38.1-5+deb12u4" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libsmartcols1)" ge "2.38.1-5+deb12u4" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libuuid1)" ge "2.38.1-5+deb12u4" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' mount)" ge "2.38.1-5+deb12u4" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' util-linux)" ge "2.38.1-5+deb12u4" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' util-linux-extra)" ge "2.38.1-5+deb12u4" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libc-bin)" ge "2.36-9+deb12u15" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libc6)" ge "2.36-9+deb12u15" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' login)" ge "1:4.13.1+dfsg1-0+deb12u1" \
	&& dpkg --compare-versions "$(dpkg-query -W -f='${Version}' passwd)" ge "1:4.13.1+dfsg1-0+deb12u1" \
	&& rm -rf /var/lib/apt/lists/* \
	&& useradd --system --uid 10001 --home /app --shell /usr/sbin/nologin aipermission \
	&& mkdir -p /app/data \
	&& chown -R aipermission:nogroup /app

COPY --from=build /out/aipermission /usr/local/bin/aipermission
COPY backend/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 8080

ENTRYPOINT ["/entrypoint.sh"]
CMD ["aipermission"]
