FROM node:24-alpine AS build
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ .
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home relovio && mkdir data && chown relovio data
COPY backend/app ./app
COPY --from=build /ui/dist /srv/frontend/dist
ENV PUBLIC_URL=http://localhost:8000 PYTHONDONTWRITEBYTECODE=1
USER relovio
EXPOSE 8000
CMD ["python","-m","uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
