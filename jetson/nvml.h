// Stand-in for NVIDIA's monitoring header, which the Jetson's tools do not include. Only the names that ggml-cuda.cu mentions.
// The engine looks the real functions up while it runs. The Jetson has no such library, so it skips them; none of this is ever called.
#pragma once
#ifdef __cplusplus
extern "C" {
#endif
typedef enum { NVML_SUCCESS = 0, NVML_ERROR_UNKNOWN = 999 } nvmlReturn_t;
typedef struct nvmlDevice_st * nvmlDevice_t;
typedef enum { NVML_BRAND_UNKNOWN = 0, NVML_BRAND_QUADRO = 1, NVML_BRAND_QUADRO_RTX = 12, NVML_BRAND_NVIDIA_RTX = 13 } nvmlBrandType_t;
nvmlReturn_t nvmlInit_v2(void);
nvmlReturn_t nvmlShutdown(void);
nvmlReturn_t nvmlDeviceGetHandleByPciBusId_v2(const char * pciBusId, nvmlDevice_t * device);
nvmlReturn_t nvmlDeviceGetBrand(nvmlDevice_t device, nvmlBrandType_t * type);
#ifdef __cplusplus
}
#endif
