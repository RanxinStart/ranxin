FROM nginx:alpine

RUN mkdir -p /etc/nginx/conf.d \
    /etc/nginx/sites-available \
    /etc/nginx/sites-enabled \
    /etc/nginx/locations && \
    rm -f /etc/nginx/conf.d/default.conf

COPY nginx.conf /etc/nginx/nginx.conf
COPY conf.d/ /etc/nginx/conf.d/
COPY locations/ /etc/nginx/locations/
COPY sites-available/ /etc/nginx/sites-available/
RUN ln -sf /etc/nginx/sites-available/ranxin.cc.conf /etc/nginx/sites-enabled/

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]