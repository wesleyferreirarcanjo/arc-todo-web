FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci

ARG VITE_API_BASE_URL=http://localhost:3000
ARG VITE_CHAT_API_BASE_URL=http://localhost:8010
ARG VITE_GOOGLE_CLIENT_ID=
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_CHAT_API_BASE_URL=$VITE_CHAT_API_BASE_URL
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID

# Installer and feed changes must not invalidate TypeScript or Vite.
COPY --exclude=public/arc-windows . .
RUN npm run build

FROM nginx:1.27-alpine AS runner

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
# Keep the installer archive cached when the feed changes or is withdrawn.
COPY public/arc-windows/*.exe /usr/share/nginx/html/arc-windows/
COPY --exclude=*.exe public/arc-windows/ /usr/share/nginx/html/arc-windows/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1/" || exit 1

CMD ["nginx", "-g", "daemon off;"]
