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
})

test("ProjectsPage renders Authored Projects above Open-Source Contributions with counts and contribution lines", () => {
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
  assert.match(html, /3 projects/)
  assert.match(html, /6 projects/)

  const firstAuthoredIdx = html.indexOf("atmospheric-science-research")
  const firstContributionIdx = html.indexOf("SpeedyWeather.jl")
  assert.ok(firstAuthoredIdx > authoredHeadingIdx && firstAuthoredIdx < contributionsHeadingIdx)
  assert.ok(firstContributionIdx > contributionsHeadingIdx)

  const contributionLabels = html.match(/Contribution:/g) ?? []
  assert.equal(contributionLabels.length, 6, "renders Contribution: label on all 6 contributed entries")
  assert.equal(html.includes("Contributor"), false, "omits redundant Contributor tag")
})
