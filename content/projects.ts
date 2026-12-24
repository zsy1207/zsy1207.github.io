import type { LocalizedText } from "@/content/types"

export type ProjectOwnership = "authored" | "contribution"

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
}

export type Project = AuthoredProject | ContributedProject

export const PROJECTS: Project[] = [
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
      en: "Fixed divergence and curl radius scaling, ParticleTracker coordinate units, output time-origin precision, and the nondivergent-flow test.",
      zh: "修复了散度与旋度累加的半径缩放、ParticleTracker 经纬度单位、输出时间起点精度以及无辐散流测试。",
    },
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
      en: "Fixed graph edges linking sparse observations to the wrong batch sample and added PyTorch and PyG CI checks.",
      zh: "修复了批处理时将稀疏观测连到其他样本的图边索引，并为 PyTorch 和 PyG 补充了 CI 检查。",
    },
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
      en: "Fixed JTWC issue-time precision parsing and submitted fixes for satellite calibration, WRF precipitation, tropical-cyclone wind radii, and polar globe rendering.",
      zh: "修复了 JTWC 报文时间精度解析，并提交了卫星定标、WRF 降水重建、热带气旋风圈方向及极区绘制等改进。",
    },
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
      en: "Added optional monthly external ozone forcing with historical experiments, preserved sea-ice compactness across steps, and tightened run-limit and MPI error checks.",
      zh: "新增可选逐月外部臭氧强迫及历史试验配置，修复时间步间海冰密集度保持问题，并完善步数上限与 MPI 报错检查。",
    },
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
      en: "Fixed curly-vector rendering in skyborn-plot for Fortran-contiguous NumPy arrays, axes display-transform updates, and vector key scaling in tight exports.",
      zh: "修复了 skyborn-plot 曲线矢量绘制中 Fortran 连续数组采样、坐标变换刷新以及紧凑导出时参考箭标缩放的问题。",
    },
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
      en: "Implemented optional plan-wide shared reset-cycle start dates alongside per-key cycles, including database migration and quota-window UI updates.",
      zh: "实现了可选的计划统一重置周期起点模式（与单 Key 独立周期并存），包含数据库迁移及额度窗口界面调整。",
    },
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
