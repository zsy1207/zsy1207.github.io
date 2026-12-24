import type { LocalizedText } from "@/content/types"

export type ProjectOwnership = "authored" | "contribution"

export type ContributionLinkStatus = "merged" | "open" | "closed" | "integrated"

export interface ContributionLink {
  label: string
  href: string
  status: ContributionLinkStatus
}

interface BaseProject {
  title: string
  href: string
  tags: LocalizedText[]
  description: LocalizedText
}

export interface AuthoredProject extends BaseProject {
  ownership: "authored"
}

export interface ContributedProject extends BaseProject {
  ownership: "contribution"
  contribution: LocalizedText
  contributionLinks: ContributionLink[]
}

export type Project = AuthoredProject | ContributedProject

export const PROJECTS: Project[] = [
  {
    title: "OpenLBM",
    href: "https://github.com/zsy1207/OpenLBM",
    ownership: "authored",
    tags: [
      { en: "Atmospheric Model", zh: "大气模式" },
      { en: "C++20 / OpenMP", zh: "C++20 / OpenMP" },
      { en: "Python", zh: "Python" },
    ],
    description: {
      en: "A dry linear baroclinic model for atmospheric research, with a C++20/OpenMP spectral core, matrix-free steady solves and time integration, and a Python API supporting NetCDF4, xarray and GRIB2.",
      zh: "面向大气科学研究的干线性斜压模式，采用 C++20 和 OpenMP 谱方法内核，提供无矩阵稳态求解、时间积分，以及支持 NetCDF4、xarray 和 GRIB2 的 Python API。",
    },
  },
  {
    title: "SpeedyWeather.jl",
    href: "https://github.com/SpeedyWeather/SpeedyWeather.jl",
    ownership: "contribution",
    tags: [
      { en: "Climate Model", zh: "气候模式" },
      { en: "Julia", zh: "Julia" },
    ],
    description: {
      en: "A global atmospheric model for research and teaching, written in Julia. It supports barotropic, shallow-water and primitive equations on many grids, runs on GPUs, and is differentiable with Enzyme.jl.",
      zh: "用 Julia 编写、面向科研与教学的全球大气模式，支持正压涡度、浅水和原始方程及多种网格，可在 GPU 上运行，并能借助 Enzyme.jl 自动微分。",
    },
    contribution: {
      en: "Merged fixes for divergence and curl radius scaling, ParticleTracker coordinate units, output time-origin precision, and the nondivergent-flow test.",
      zh: "已合并散度与旋度累加半径缩放、ParticleTracker 经纬度单位、输出时间起点精度及无辐散流测试修复。",
    },
    contributionLinks: [
      { label: "#1454", href: "https://github.com/SpeedyWeather/SpeedyWeather.jl/pull/1454", status: "merged" },
      { label: "#1455", href: "https://github.com/SpeedyWeather/SpeedyWeather.jl/pull/1455", status: "merged" },
      { label: "#1457", href: "https://github.com/SpeedyWeather/SpeedyWeather.jl/pull/1457", status: "merged" },
      { label: "#1458", href: "https://github.com/SpeedyWeather/SpeedyWeather.jl/pull/1458", status: "merged" },
    ],
  },
  {
    title: "Graph Weather",
    href: "https://github.com/openclimatefix/graph_weather",
    ownership: "contribution",
    tags: [
      { en: "Weather Forecasting", zh: "天气预报" },
      { en: "PyTorch", zh: "PyTorch" },
    ],
    description: {
      en: "A PyTorch library for weather forecasting and data assimilation with graph neural networks.",
      zh: "用图神经网络做天气预报和资料同化的 PyTorch 开源库。",
    },
    contribution: {
      en: "Submitted a proposed fix for sparse-encoder graph edges linking observations to the wrong batch sample, with targeted regression tests for both encoders.",
      zh: "提交了稀疏编码器批处理图边索引修复提案（避免将稀疏观测连到其他样本），并补充了对两类编码器的针对性回归测试。",
    },
    contributionLinks: [
      { label: "#260", href: "https://github.com/openclimatefix/graph_weather/pull/260", status: "open" },
    ],
  },
  {
    title: "xue",
    href: "https://github.com/ringsaturn/xue",
    ownership: "contribution",
    tags: [
      { en: "Weather Data", zh: "气象数据" },
      { en: "Visualization", zh: "可视化" },
    ],
    description: {
      en: "A browser viewer for live forecast models, radar and satellite data, served as static Zarr files from a CDN with no API server, decoded in WebAssembly and drawn with WebGL2.",
      zh: "在浏览器中查看实时数值预报、雷达和卫星资料的开源项目，数据以静态 Zarr 文件经 CDN 发布、无需 API 服务器，由 WebAssembly 解码并用 WebGL2 绘制。",
    },
    contribution: {
      en: "Merged JTWC issue-time precision parsing; proposed additional fixes for satellite calibration (reimplemented upstream), WRF precipitation, tropical-cyclone wind radii, and polar globe rendering.",
      zh: "已合并 JTWC 报文时间精度解析修复；另提交了卫星定标（上游已另行实现）、WRF 降水重建、热带气旋风圈方向及极区绘制等修复提案。",
    },
    contributionLinks: [
      { label: "#376", href: "https://github.com/ringsaturn/xue/pull/376", status: "merged" },
      { label: "#383", href: "https://github.com/ringsaturn/xue/pull/383", status: "closed" },
      { label: "#382", href: "https://github.com/ringsaturn/xue/pull/382", status: "closed" },
      { label: "#380", href: "https://github.com/ringsaturn/xue/pull/380", status: "closed" },
      { label: "#422", href: "https://github.com/ringsaturn/xue/pull/422", status: "closed" },
    ],
  },
  {
    title: "PlaSiC",
    href: "https://github.com/sunmoumou1/PlaSiC",
    ownership: "contribution",
    tags: [
      { en: "Climate Model", zh: "气候模式" },
      { en: "C", zh: "C 语言" },
    ],
    description: {
      en: "Planet Simulator in C: a fully coupled general circulation model in about 20,000 lines of C11, written to be understood, with a 400+ page textbook, CMIP-style experiments and a desktop interface.",
      zh: "Planet Simulator in C：用约两万行 C11 写成、以易读为目标的全耦合大气环流模式，配有 400 多页教程、CMIP 风格试验和桌面图形界面。",
    },
    contribution: {
      en: "Proposed optional monthly external ozone forcing with historical experiments, tighter run-limit and MPI error checks, and a sea-ice compactness fix (closed without merging; resolved upstream).",
      zh: "提交了可选逐月外部臭氧强迫及历史试验配置、步数上限与 MPI 报错检查，以及海冰密集度修复提案（未直接合并，已由上游另行修复）。",
    },
    contributionLinks: [
      { label: "#11", href: "https://github.com/sunmoumou1/PlaSiC/pull/11", status: "open" },
      { label: "#12", href: "https://github.com/sunmoumou1/PlaSiC/pull/12", status: "open" },
      { label: "#13", href: "https://github.com/sunmoumou1/PlaSiC/pull/13", status: "open" },
      { label: "#6", href: "https://github.com/sunmoumou1/PlaSiC/pull/6", status: "closed" },
    ],
  },
  {
    title: "Skyborn",
    href: "https://github.com/skyborn-org/Skyborn",
    ownership: "contribution",
    tags: [
      { en: "Atmospheric Science", zh: "大气科学" },
      { en: "Python / Rust", zh: "Python / Rust" },
    ],
    description: {
      en: "A Python toolkit for atmospheric science research backed by Rust kernels: trend tests, convective indices such as CAPE and GPI, regridding and gap filling, spherical harmonic transforms, filters and causality analysis.",
      zh: "面向大气科学研究的 Python 工具包，底层由 Rust 内核加速，提供趋势检验、CAPE 与 GPI 等对流指数、插值与缺测填补、球谐变换、滤波和因果分析等功能。",
    },
    contribution: {
      en: "Merged curly-vector rendering fixes in skyborn-plot for Fortran-contiguous NumPy arrays, axes display-transform updates, and vector key scaling in tight exports.",
      zh: "已在 skyborn-plot 中合并曲线矢量绘制的 Fortran 连续数组采样、坐标变换刷新及紧凑导出参考箭标缩放修复。",
    },
    contributionLinks: [
      { label: "skyborn-plot#6", href: "https://github.com/skyborn-org/skyborn-plot/pull/6", status: "merged" },
      { label: "skyborn-plot#8", href: "https://github.com/skyborn-org/skyborn-plot/pull/8", status: "merged" },
      { label: "skyborn-plot#10", href: "https://github.com/skyborn-org/skyborn-plot/pull/10", status: "merged" },
    ],
  },
  {
    title: "atmospheric-science-research",
    href: "https://github.com/zsy1207/atmospheric-science-research",
    ownership: "authored",
    tags: [
      { en: "AI Agent Skill", zh: "AI Agent 技能" },
      { en: "Research Workflow", zh: "科研工作流" },
      { en: "Atmospheric Science", zh: "大气科学" },
    ],
    description: {
      en: "An AI agent skill focused on atmospheric and climate science workflows. It emphasizes project structure, strict data inspection, figure review loops, and publication-oriented research standards.",
      zh: "一个面向大气与气候科学研究流程的 AI Agent 技能，强调项目结构、数据前置检查、图件复核迭代，以及更接近论文产出的研究规范。",
    },
  },
  {
    title: "t3code-tray-patch",
    href: "https://github.com/zsy1207/t3code-tray-patch",
    ownership: "authored",
    tags: [
      { en: "Patch", zh: "补丁" },
      { en: "Windows", zh: "Windows" },
      { en: "Desktop App", zh: "桌面应用" },
    ],
    description: {
      en: "An unofficial patch for the T3 Code desktop app on Windows that adds close-to-tray and launch-at-login, with both switches in Settings → General and bilingual labels.",
      zh: "Windows 版 T3 Code 桌面应用的非官方补丁，加入关闭窗口时最小化到托盘和开机自启，开关位于设置 → 通用，界面支持中英文。",
    },
  },
  {
    title: "cpa-plugin-key-billing",
    href: "https://github.com/haowang02/cpa-plugin-key-billing",
    ownership: "contribution",
    tags: [
      { en: "Plugin", zh: "插件" },
      { en: "Go", zh: "Go" },
    ],
    description: {
      en: "A CLIProxyAPI plugin for billing downstream API keys. It sets spending, token, request and concurrency limits per key, supports USD and CNY pricing, routes models to upstream credentials, and offers a management page.",
      zh: "CLIProxyAPI 下游 API Key 计费与额度插件，可按 Key 限制金额、Token、请求次数和并发，支持美元与人民币定价、模型路由规则和管理页面。",
    },
    contribution: {
      en: "Proposed optional plan-wide shared reset-cycle start dates alongside per-key cycles; adopted upstream in v1.3.10 via a separate integrating commit with co-author credit.",
      zh: "提交了可选的计划统一重置周期起点提案（与单 Key 独立周期并存），已在 v1.3.10 中由上游通过单独合入提交采纳并署名共同作者。",
    },
    contributionLinks: [
      { label: "#20", href: "https://github.com/haowang02/cpa-plugin-key-billing/pull/20", status: "closed" },
      { label: "59e94ef", href: "https://github.com/haowang02/cpa-plugin-key-billing/commit/59e94ef", status: "integrated" },
    ],
  },
  {
    title: "FudanGraduateTeachingEvaluation",
    href: "https://github.com/zsy1207/FudanGraduateTeachingEvaluation",
    ownership: "authored",
    tags: [
      { en: "Userscript", zh: "油猴脚本" },
      { en: "Automation", zh: "自动化" },
      { en: "Fudan", zh: "复旦" },
    ],
    description: {
      en: 'A Tampermonkey script for Fudan graduate course evaluations. It can auto-fill "Strongly Agree" options across pending forms or complete the current evaluation form with a lightweight Chinese control panel.',
      zh: "一个面向复旦研究生评教系统的油猴脚本，可以一键遍历未评教课程并自动勾选“完全同意”后提交，也支持单独填充当前评教表单。",
    },
  },
]
