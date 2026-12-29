# syntax=docker/dockerfile:1.4

# ─── stage build ────────────────────────────────────────────────
FROM maven:3.9.16-eclipse-temurin-21 AS builder
WORKDIR /app
COPY pom.xml ./
COPY src src
RUN --mount=type=cache,target=/root/.m2/repository \
    mvn clean package -DskipTests

# ─── stage runtime ──────────────────────────────────────────────
FROM eclipse-temurin:21-jre-alpine AS runtime
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=builder --chown=app:app /app/target/product-service-*.jar /app/app.jar
ENV SPRING_PROFILES_ACTIVE=docker
ENV JAVA_OPTS=""
USER app
EXPOSE 8081
ENTRYPOINT ["sh","-c","exec java $JAVA_OPTS -jar /app/app.jar"]
