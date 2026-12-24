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

test("ProjectsPage renders Authored Projects above Open-Source Contributions with counts, contribution lines, and upstream PR links", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ProjectsPage),
    ),
  )

  const authoredHeadingIdx = html.indexOf("Authored Projects")
  const contributionsHeadingIdx = html.indexOf("Open-Source Contributions")
  assert.ok(authoredHeadingIdx > -1, "renders Authored Projects heading")
  assert.ok(contributionsHeadingIdx > authoredHeadingIdx, "renders Authored Projects before Open-Source Contributions")

  assert.match(html, /Authored tools, research workflows, and open-source contributions\./)
  assert.match(html, /4 projects/)
  assert.match(html, /6 projects/)

  const firstAuthoredIdx = html.indexOf("OpenLBM")
  const secondAuthoredIdx = html.indexOf("atmospheric-science-research")
  const firstContributionIdx = html.indexOf("SpeedyWeather.jl")
  assert.ok(firstAuthoredIdx > authoredHeadingIdx && firstAuthoredIdx < secondAuthoredIdx)
  assert.ok(secondAuthoredIdx < contributionsHeadingIdx)
  assert.ok(firstContributionIdx > contributionsHeadingIdx)

  const contributionLabels = html.match(/Contribution:/g) ?? []
  assert.equal(contributionLabels.length, 6, "renders Contribution: label on all 6 contributed entries")
  const upstreamLabels = html.match(/Upstream PRs:/g) ?? []
  assert.equal(upstreamLabels.length, 6, "renders Upstream PRs: label on all 6 contributed entries")
  assert.ok(html.includes("https://github.com/openclimatefix/graph_weather/pull/260"))
  assert.ok(html.includes("https://github.com/sunmoumou1/PlaSiC/pull/11"))
  assert.ok(html.includes("https://github.com/sunmoumou1/PlaSiC/pull/6"))
  assert.equal(html.includes("Contributor"), false, "omits redundant Contributor tag")
})
