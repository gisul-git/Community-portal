# ===========================================================
#  GisulMatch Backend Dockerfile (with FAISS + OCR + DOCX)
# ===========================================================
FROM python:3.12-slim

# Install system-level dependencies required for resume processing
RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice \
    poppler-utils \
    tesseract-ocr \
    tesseract-ocr-eng \
    antiword \
    fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# Set workdir
WORKDIR /app

# Install Python dependencies (cache-friendly)
COPY ./backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

# Copy backend source code after dependencies
COPY ./backend /app

# Environment
ENV PYTHONUNBUFFERED=1
ENV PYTHONDONTWRITEBYTECODE=1

# Expose backend port
EXPOSE 8000

# Command to start FastAPI app
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
