import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"

globalThis.React = React

test("publication citation, plainCitation, and BibTeX are synchronized with official published metadata", async () => {
  const { PUBLICATION_GROUPS } = await import("../content/publications")
  const allPublications = PUBLICATION_GROUPS.flatMap((group) => group.publications)
  const getPublication = (id: string) => {
    const pub = allPublications.find((item) => item.id === id)
    assert.ok(pub, `Expected publication "${id}" to exist`)
    return pub
  }

  const aas = getPublication("xiao-2026-aas")
  const aasHtml = renderToStaticMarkup(React.createElement(React.Fragment, null, aas.citation))
  assert.match(aasHtml, /Advances in Atmospheric Sciences, 43\(11\), 2484–2499\./)
  assert.match(aas.plainCitation, /Advances in Atmospheric Sciences, 43\(11\), 2484–2499\./)
  assert.match(aas.plainCitation, /https:\/\/doi\.org\/10\.1007\/s00376-026-6125-2$/)
  assert.match(aas.bibtex, /volume = \{43\}/)
  assert.match(aas.bibtex, /number = \{11\}/)
  assert.match(aas.bibtex, /pages = \{2484--2499\}/)
  assert.match(aas.bibtex, /title = \{Climate responses to vegetation greening in \{China\} and \{India\} and their combined effects\}/)

  const atmosres = getPublication("wang-2026-atmosres")
  const atmosresHtml = renderToStaticMarkup(React.createElement(React.Fragment, null, atmosres.citation))
  assert.match(atmosresHtml, /Atmospheric Research, 338, 108949\./)
  assert.match(atmosres.plainCitation, /Atmospheric Research, 338, 108949\./)
  assert.match(atmosres.plainCitation, /https:\/\/doi\.org\/10\.1016\/j\.atmosres\.2026\.108949$/)
  assert.match(atmosres.bibtex, /volume = \{338\}/)
  assert.match(atmosres.bibtex, /pages = \{108949\}/)
  assert.match(
    atmosres.bibtex,
    /title = \{Sequential tropical cyclones and intraseasonal waves drive the record-breaking circulation-convection decoupling of the 2023 \{South China Sea\} summer monsoon onset\}/,
  )

  const atmosphere = getPublication("xiao-2026-atmosphere")
  const atmosphereHtml = renderToStaticMarkup(React.createElement(React.Fragment, null, atmosphere.citation))
  assert.match(atmosphereHtml, /Atmosphere, 17\(5\), 486\./)
  assert.match(atmosphere.plainCitation, /Atmosphere, 17\(5\), 486\./)
  assert.match(atmosphere.plainCitation, /https:\/\/doi\.org\/10\.3390\/atmos17050486$/)
  assert.match(atmosphere.bibtex, /volume = \{17\}/)
  assert.match(atmosphere.bibtex, /number = \{5\}/)
  assert.match(atmosphere.bibtex, /pages = \{486\}/)
  assert.match(
    atmosphere.bibtex,
    /title = \{Seasonal Differences in the Local and Teleconnected Climate Responses to Vegetation Greening in \{China\} and \{India\}\}/,
  )
})
