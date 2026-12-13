# py-create-nova 项目

这是一个使用Python和Selenium进行网页自动化操作的项目。

## 项目概述
该项目主要通过Selenium库实现对网页元素的操作，具体功能包括打开指定网页并点击特定元素。

## 依赖安装
项目依赖Selenium库，可通过以下命令安装：
```bash
pip install selenium
```

## 使用方法
运行 `src/browser_access.py` 文件即可执行自动化操作。

## 注意事项
请确保你的系统中已经安装了Chrome浏览器，并且下载了对应版本的ChromeDriver。
## 收纳说明

仓库副本去掉了固定会话、代理、证书校验例外和本机路径。运行前通过进程环境提供 NOVA_PAGE_URL，指定有权导出的公开 HTTPS 目录页。页面需要符合原项目的章节与正文选择器。输出在本项目 export 目录，不入库。
