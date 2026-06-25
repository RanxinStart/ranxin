FROM python:3.12-slim

WORKDIR /app

ENV TZ=Asia/Shanghai
RUN ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

RUN pip config set global.index-url https://mirrors.aliyun.com/pypi/simple/ \
    && pip install --no-cache-dir --upgrade pip

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN echo "export BUILD_TIME=\"$(date +"%Y-%m-%d %H:%M")\"" >> /etc/profile.d/build_time.sh

EXPOSE 8001

CMD ["bash", "-c", "source /etc/profile.d/build_time.sh && python server.py"]
