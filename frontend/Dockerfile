FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_API_BASE_URL=http://localhost:8000
ARG VITE_OIDC_AUTHORIZATION_URL=
ARG VITE_OIDC_TOKEN_URL=
ARG VITE_OIDC_CLIENT_ID=
ARG VITE_OIDC_AUDIENCE=
ARG VITE_OIDC_REDIRECT_URI=http://localhost:5173/auth/callback
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_OIDC_AUTHORIZATION_URL=${VITE_OIDC_AUTHORIZATION_URL}
ENV VITE_OIDC_TOKEN_URL=${VITE_OIDC_TOKEN_URL}
ENV VITE_OIDC_CLIENT_ID=${VITE_OIDC_CLIENT_ID}
ENV VITE_OIDC_AUDIENCE=${VITE_OIDC_AUDIENCE}
ENV VITE_OIDC_REDIRECT_URI=${VITE_OIDC_REDIRECT_URI}
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
