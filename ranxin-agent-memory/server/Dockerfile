FROM python:3.12-slim

WORKDIR /app

ENV TZ=Asia/Shanghai
RUN ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

RUN pip config set global.index-url https://mirrors.aliyun.com/pypi/simple/ \
    && pip install --no-cache-dir --upgrade pip

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt


ARG BUILD_TIME

COPY set_build_time.sh .
RUN chmod +x set_build_time.sh && BUILD_TIME=$BUILD_TIME ./set_build_time.sh

COPY . .

EXPOSE 80

CMD ["bash", "-c", "source /etc/profile.d/build_time.sh && python -u app.py"]
