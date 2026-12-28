FROM python:3.12-alpine
WORKDIR /app
RUN apk add --no-cache libstdc++
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .
RUN mkdir -p /data
ENV ROAMLEDGER_DB=/data/roamledger.db
ENV PORT=8080
EXPOSE 8080
CMD ["gunicorn", "-b", "0.0.0.0:8080", "-w", "1", "--threads", "8", "--timeout", "90", "--graceful-timeout", "30", "app:APP"]