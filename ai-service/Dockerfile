FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# O modelo e treinado e avaliado durante o build: as duas instancias usam exatamente o mesmo modelo.
RUN python treinar.py
# 2 processos por container: aproveita dois núcleos do processador
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001", "--workers", "2"]
