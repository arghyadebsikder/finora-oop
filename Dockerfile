# Build stage: compile the app into one jar.
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B -DskipTests package

# Run stage: a small Java 21 image that only runs the jar.
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/banking-*.jar app.jar

# Hosted settings. Render supplies PORT; the database values come from Render's environment variables.
ENV SPRING_PROFILES_ACTIVE=postgres
ENV SERVER_ADDRESS=0.0.0.0
EXPOSE 8080
# Keep memory low so the app fits Render's free plan (512 MB).
ENTRYPOINT ["java", "-Xmx300m", "-XX:+UseSerialGC", "-jar", "app.jar"]
