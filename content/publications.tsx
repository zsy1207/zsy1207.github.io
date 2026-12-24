import type { ReactNode } from "react"
import type { Language } from "@/content/types"

export interface Publication {
  id: string
  language: Language
  citation: ReactNode
  doiUrl?: string
  plainCitation: string
  bibtex: string
}

interface PublicationYearGroup {
  year: string
  publications: Publication[]
}

export const PUBLICATION_GROUPS: PublicationYearGroup[] = [
  {
    year: "2026",
    publications: [
      {
        id: "xiao-2026-aas",
        language: "en",
        citation: (
          <>
            Xiao, M., Yu, M., <strong>Zhou, S.</strong>, Zhu, J., Zhang, J., Chen, H., &amp; Chen, C. (2026). Climate
            responses to vegetation greening in China and India and their combined effects. Advances in Atmospheric
            Sciences, 43(11), 2484–2499.
          </>
        ),
        doiUrl: "https://doi.org/10.1007/s00376-026-6125-2",
        plainCitation:
          "Xiao, M., Yu, M., Zhou, S., Zhu, J., Zhang, J., Chen, H., & Chen, C. (2026). Climate responses to vegetation greening in China and India and their combined effects. Advances in Atmospheric Sciences, 43(11), 2484–2499. https://doi.org/10.1007/s00376-026-6125-2",
        bibtex: `@article{xiao2026climate,
  author = {Xiao, M. and Yu, M. and Zhou, S. and Zhu, J. and Zhang, J. and Chen, H. and Chen, C.},
  title = {Climate responses to vegetation greening in {China} and {India} and their combined effects},
  journal = {Advances in Atmospheric Sciences},
  volume = {43},
  number = {11},
  pages = {2484--2499},
  year = {2026},
  doi = {10.1007/s00376-026-6125-2},
  url = {https://doi.org/10.1007/s00376-026-6125-2}
}`,
      },
      {
        id: "wang-2026-atmosres",
        language: "en",
        citation: (
          <>
            Wang, X., <strong>Zhou, S.</strong>, &amp; Zhou, W. (2026). Sequential tropical cyclones and intraseasonal
            waves drive the record-breaking circulation-convection decoupling of the 2023 South China Sea summer
            monsoon onset. Atmospheric Research, 338, 108949.
          </>
        ),
        doiUrl: "https://doi.org/10.1016/j.atmosres.2026.108949",
        plainCitation:
          "Wang, X., Zhou, S., & Zhou, W. (2026). Sequential tropical cyclones and intraseasonal waves drive the record-breaking circulation-convection decoupling of the 2023 South China Sea summer monsoon onset. Atmospheric Research, 338, 108949. https://doi.org/10.1016/j.atmosres.2026.108949",
        bibtex: `@article{wang2026sequential,
  author = {Wang, X. and Zhou, S. and Zhou, W.},
  title = {Sequential tropical cyclones and intraseasonal waves drive the record-breaking circulation-convection decoupling of the 2023 {South China Sea} summer monsoon onset},
  journal = {Atmospheric Research},
  volume = {338},
  pages = {108949},
  year = {2026},
  doi = {10.1016/j.atmosres.2026.108949},
  url = {https://doi.org/10.1016/j.atmosres.2026.108949}
}`,
      },
      {
        id: "xiao-2026-atmosphere",
        language: "en",
        citation: (
          <>
            Xiao, M., Yu, M., &amp; <strong>Zhou, S.</strong> (2026). Seasonal Differences in the Local and Teleconnected
            Climate Responses to Vegetation Greening in China and India. Atmosphere, 17(5), 486.
          </>
        ),
        doiUrl: "https://doi.org/10.3390/atmos17050486",
        plainCitation:
          "Xiao, M., Yu, M., & Zhou, S. (2026). Seasonal Differences in the Local and Teleconnected Climate Responses to Vegetation Greening in China and India. Atmosphere, 17(5), 486. https://doi.org/10.3390/atmos17050486",
        bibtex: `@article{xiao2026seasonal,
  author = {Xiao, M. and Yu, M. and Zhou, S.},
  title = {Seasonal Differences in the Local and Teleconnected Climate Responses to Vegetation Greening in {China} and {India}},
  journal = {Atmosphere},
  volume = {17},
  number = {5},
  pages = {486},
  year = {2026},
  doi = {10.3390/atmos17050486},
  url = {https://doi.org/10.3390/atmos17050486}
}`,
      },
    ],
  },
]
