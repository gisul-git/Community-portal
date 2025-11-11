# ===========================================================
#  GisulMatch Frontend Dockerfile
# ===========================================================

# Stage 1: Build
FROM node:20-alpine AS builder
WORKDIR /app
COPY ./frontend /app
RUN npm install && npm run build

# Stage 2: Serve static build
FROM nginx:stable-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80

# Nginx will serve frontend
CMD ["nginx", "-g", "daemon off;"]
