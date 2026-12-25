import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { PROJECTS } from "../content/projects"
import { LanguageProvider } from "../context/language-context"
import { ProjectsPage } from "../components/pages/projects-page"

// tsconfig.json uses "jsx": "preserve" without React imports in .tsx components.
;(globalThis as unknown as { React: typeof React }).React = React

test("PROJECTS separates authored repositories from open-source contributions with bilingual notes", () => {
  const authored = PROJECTS.filter((p) => p.ownership === "authored")
  const contributions = PROJECTS.filter((p) => p.ownership === "contribution")

  assert.deepEqual(
    authored.map((p) => p.title),
    [
      "OpenLBM",
      "atmospheric-science-research",
      "t3code-tray-patch",
      "FudanGraduateTeachingEvaluation",
    ],
  )
  assert.equal(contributions.length, 6)

  for (const project of contributions) {
    assert.ok(
      project.contribution.en.trim().length > 0,
      `${project.title}: missing English contribution summary`,
    )
    assert.ok(
      project.contribution.zh.trim().length > 0,
      `${project.title}: missing Chinese contribution summary`,
    )
    assert.ok(
      project.contributionLinks.length > 0,
      `${project.title}: missing upstream PR/commit links`,
    )
    for (const link of project.contributionLinks) {
      assert.match(
        link.href,
        /^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:pull\/\d+|commit\/[0-9a-f]+)$/,
        `${project.title}: invalid upstream link ${link.href}`,
      )
    }
    for (const tag of project.tags) {
      assert.notEqual(
        tag.en,
        "Contributor",
        `${project.title}: redundant Contributor tag should be removed`,
      )
      assert.notEqual(
        tag.zh,
        "贡献者",
        `${project.title}: redundant 贡献者 tag should be removed`,
      )
    }
  }

  const graphWeather = contributions.find((p) => p.title === "Graph Weather")
  assert.ok(graphWeather)
  assert.match(graphWeather.contribution.en, /submitted|proposed/i)
  assert.match(graphWeather.contribution.en, /targeted regression tests for both encoders/i)
  assert.doesNotMatch(graphWeather.contribution.en, /\bCI checks\b/i)
  assert.match(graphWeather.contribution.zh, /提交|提案/)
  assert.match(graphWeather.contribution.zh, /针对性回归测试/)
  assert.doesNotMatch(graphWeather.contribution.zh, /CI 检查/)
  assert.deepEqual(
    graphWeather.contributionLinks.map((l) => [l.href, l.status]),
    [["https://github.com/openclimatefix/graph_weather/pull/260", "open"]],
  )

  const plasic = contributions.find((p) => p.title === "PlaSiC")
  assert.ok(plasic)
  assert.match(plasic.contribution.en, /proposed|submitted/i)
  assert.match(plasic.contribution.en, /closed without merging/i)
  assert.match(plasic.contribution.zh, /提交|提案/)
  assert.match(plasic.contribution.zh, /未直接合并/)
  assert.ok(
    plasic.contributionLinks.some(
      (l) => l.href === "https://github.com/sunmoumou1/PlaSiC/pull/11" && l.status === "open",
    ),
  )
  assert.ok(
    plasic.contributionLinks.some(
      (l) => l.href === "https://github.com/sunmoumou1/PlaSiC/pull/6" && l.status === "closed",
    ),
  )
})

test("ProjectsPage renders one bilingual list in project order with one repository link per row", () => {
  const html = renderToStaticMarkup(
    React.createElement(LanguageProvider, null, React.createElement(ProjectsPage)),
  )

  assert.match(html, /Scripts, tools, and research workflows\./)
  assert.match(html, /整理脚本、工具与研究工作流。/)
  assert.doesNotMatch(html, /Authored Projects|Open-Source Contributions|自主项目|开源贡献/)
  assert.equal(html.match(/<ul\b/g)?.length, 1)
  assert.deepEqual(
    Array.from(html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g), (match) => match[1]),
    PROJECTS.map((project) => project.title),
  )
  assert.deepEqual(
    Array.from(html.matchAll(/<a [^>]*href="([^"]+)"/g), (match) => match[1]),
    PROJECTS.map((project) => project.href),
  )
  const rows = html.split("</li>")
  PROJECTS.forEach((project, index) => {
    const isContribution = project.ownership === "contribution"
    assert.equal(rows[index].includes("Contributor"), isContribution, project.title)
    assert.equal(rows[index].includes("贡献者"), isContribution, project.title)
  })
})
