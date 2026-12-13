import { useState } from "preact/hooks";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";

function App() {
  // 从 localStorage 中读取保存的宽度和高度值
  const [images, setImages] = useState<File[]>([]);
  const [processedImages, setProcessedImages] = useState<{ [key: string]: string }>({});
  const [width, setWidth] = useState(localStorage.getItem('image-resizer-width') || "800");
  const [height, setHeight] = useState(localStorage.getItem('image-resizer-height') || "600");
  const [loading, setLoading] = useState<{ [key: string]: boolean }>({});
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  const handleImageSelect = (e: Event) => {
    const target = e.target as HTMLInputElement;
    if (target.files) {
      const selectedImages = Array.from(target.files);
      setImages(selectedImages);
      setProcessedImages({});
      setLoading({});
    }
  };

  const handleResize = async () => {
    if (images.length === 0) return;

    // 为每个图片设置加载状态
    const newLoading: { [key: string]: boolean } = {};
    images.forEach(image => {
      newLoading[image.name] = true;
    });
    setLoading(newLoading);

    // 初始化处理结果对象
    const processed: { [key: string]: string } = {};

    // 分批处理图片，每批处理2张，避免一次性处理过多图片
    const batchSize = 2;
    for (let i = 0; i < images.length; i += batchSize) {
      const batch = images.slice(i, i + batchSize);

      // 并行处理当前批次的图片
      const batchPromises = batch.map(async (image) => {
        try {
          const arrayBuffer = await image.arrayBuffer();
          const uint8Array = new Uint8Array(arrayBuffer);

          // 优化：直接传递Uint8Array，避免Array.from创建新数组
          const result = await invoke("resize_image", {
            image: Array.from(uint8Array),
            width: parseInt(width),
            height: parseInt(height)
          });

          return { name: image.name, data: `data:image/png;base64,${result}` };
        } catch (error) {
          console.error(`处理图片 ${image.name} 失败:`, error);
          return { name: image.name, data: null };
        }
      });

      // 等待当前批次处理完成
      const batchResults = await Promise.all(batchPromises);

      // 更新处理结果和加载状态
      batchResults.forEach(result => {
        if (result.data) {
          processed[result.name] = result.data;
        }
        // 只更新当前批次的加载状态
        setLoading(prev => ({ ...prev, [result.name]: false }));
      });

      // 每批次处理完成后更新一次处理结果，避免多次渲染
      setProcessedImages({ ...processed });
    }
  };

  const handleSaveToZip = async () => {
    if (Object.keys(processedImages).length === 0) return;

    try {
      await invoke("save_to_zip", {
        images: Object.entries(processedImages).map(([name, dataUrl]) => ({
          name,
          data_url: dataUrl
        }))
      });
      alert("保存成功！文件已保存为 resized_images.zip");
    } catch (error) {
      console.error("保存失败:", error);
      alert("保存失败，请重试");
    }
  };

  const handleImageClick = (src: string) => {
    setSelectedImage(src);
  };

  const handleClosePreview = () => {
    setSelectedImage(null);
  };

  const handleReselectImages = () => {
    setImages([]);
    setProcessedImages({});
    setLoading({});
  };

  return (
    <div class="app-container">
      <div class="left-center-section">
        <h2>图片处理</h2>
        {images.length === 0 ? (
          <label class="placeholder upload-area">
            <p>选择图片开始</p>
            <p class="hint">点击或拖拽图片到此处</p>
            <input type="file" multiple accept="image/*" onChange={handleImageSelect} class="file-input" />
          </label>
        ) : (
          <div class="image-list">
            {images.map((image, index) => (
              <div key={index} class="image-pair">
                <div class="original-image">
                  <img
                    src={URL.createObjectURL(image)}
                    alt={image.name}
                    onClick={() => handleImageClick(URL.createObjectURL(image))}
                    class="clickable"
                  />
                  <p>{image.name}</p>
                </div>
                <div class="arrow">→</div>
                <div class="processed-image">
                  {loading[image.name] ? (
                    <div class="loading">
                      <div class="loading-content">
                        <div class="spin"></div>
                        <p class="loading-text">处理中...</p>
                      </div>
                    </div>
                  ) : processedImages[image.name] ? (
                    <>
                      <img
                        src={processedImages[image.name]}
                        alt={`${image.name} (processed)`}
                        onClick={() => handleImageClick(processedImages[image.name])}
                        class="clickable"
                      />
                      <p>{image.name}</p>
                    </>
                  ) : (
                    <div class="placeholder small">
                      <p>执行调整后显示结果</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div class="right-section">
        <h2>操作设置</h2>
        <div class="form-group">
          <label>宽度 (px):</label>
          <input
            type="number"
            value={width}
            onChange={(e) => {
              const newWidth = (e.target as HTMLInputElement).value;
              setWidth(newWidth);
              // 保存到 localStorage
              localStorage.setItem('image-resizer-width', newWidth);
            }}
          />
        </div>
        <div class="form-group">
          <label>高度 (px):</label>
          <input
            type="number"
            value={height}
            onChange={(e) => {
              const newHeight = (e.target as HTMLInputElement).value;
              setHeight(newHeight);
              // 保存到 localStorage
              localStorage.setItem('image-resizer-height', newHeight);
            }}
          />
        </div>

        <button class="btn resize-btn" onClick={handleResize}>确认调整</button>
        <button class="btn save-btn" onClick={handleSaveToZip}>保存到zip</button>
        <button class="btn reselect-btn" onClick={handleReselectImages}>重新选择图片</button>
      </div>

      {/* 图片预览模态框 */}
      {selectedImage && (
        <div class="modal" onClick={handleClosePreview}>
          <div class="modal-content" onClick={(e) => e.stopPropagation()}>
            <button class="close-btn" onClick={handleClosePreview}>&times;</button>
            <img src={selectedImage} alt="预览" />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
