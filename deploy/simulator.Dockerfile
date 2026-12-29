FROM python:3.12-slim
WORKDIR /data
COPY requirements.txt /sim/requirements.txt
RUN pip install --no-cache-dir -r /sim/requirements.txt
COPY *.py /sim/
CMD ["python", "-u", "/sim/device.py"]
