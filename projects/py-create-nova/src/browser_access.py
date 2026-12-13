"""导出自己有权访问的公开网页，不导入本地浏览器会话。"""
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By

export_dir = Path(__file__).resolve().parents[1] / "export"

# 定义一个函数，用于获取class为p-eplist列表中的链接
def get_links(driver):
    elements = driver.find_elements(By.CLASS_NAME, 'p-eplist')
    links = []
    for element in elements:
        link_elements = element.find_elements(By.TAG_NAME, 'a')
        for link_element in link_elements:
            links.append(link_element.get_attribute('href'))
    return links


# 定义一个函数，用于获取class为p-novel__body的内容
def get_content(driver, index):
    titleElement = driver.find_element(By.CLASS_NAME, 'p-novel__title--rensai')
    textElement = driver.find_element(By.CLASS_NAME, 'p-novel__body')
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", titleElement.text)[:96]
    (export_dir / f"{index}-{name}.txt").write_text(textElement.text, encoding="utf8")


if __name__ == "__main__":
    address = os.environ.get("NOVA_PAGE_URL", "")
    origin = urlsplit(address)
    if origin.scheme != "https" or not origin.hostname or origin.username or origin.password:
        raise SystemExit("请设置 NOVA_PAGE_URL 为有权访问的公开 HTTPS 目录页")
    export_dir.mkdir(exist_ok=True)
    chrome_options = Options()
    chrome_options.add_argument("--headless")
    with webdriver.Chrome(options=chrome_options) as driver:
        driver.get(address)
        for index, link in enumerate(get_links(driver), start=1):
            if link and urlsplit(link)[:2] == origin[:2]:
                driver.get(link)
                get_content(driver, index)
