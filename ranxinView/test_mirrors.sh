#!/bin/bash
for m in docker.1ms.run mirror.baidubce.com docker.nju.edu.cn docker.m.daocloud.io docker.rainbond.cc hub.rat.dev docker.anyhub.us.kg; do
  echo -n "$m: "
  curl -s -I -m 3 "https://$m/v2/" | head -n 1
done
