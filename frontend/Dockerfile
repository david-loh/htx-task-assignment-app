FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./

FROM base AS build
RUN npm ci
COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY src ./src
ARG VITE_API_BASE_URL=http://localhost:3000/api
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV NO_UPDATE_CHECK=1
RUN npm install -g serve@14.2.8 && npm cache clean --force
COPY --from=build /app/dist ./dist

USER node
EXPOSE 5173
CMD ["serve", "-s", "dist", "-l", "5173"]
