# aabconnecting-landing

aabconnecting.com 홈페이지. GitHub Pages가 main 브랜치를 Jekyll로 빌드합니다. main에 올리면 1~2분 뒤 반영됩니다.

| 위치 | 내용 |
| --- | --- |
| `index.html`, `en/index.html` | 국문·영문 홈. 후기 받기와 인사이트는 영문에만 있습니다. `en/index.html` 맨 위 `---` 두 줄은 후기·인사이트를 자동으로 넣기 위한 것이라 지우면 안 됩니다. |
| `en/korean-english-interpreter-seoul/` | 영문 통역 전용 페이지(비즈니스 미팅·협상). FAQ를 고칠 때는 화면 글과 위쪽 JSON-LD 글을 똑같이 맞춥니다. |
| `_posts/YYYY-MM-DD-slug.md` | 영문 인사이트 글. 주소는 `/en/insights/slug/`. 첫 글이 올라가면 메뉴와 홈의 Insights 칸이 자동으로 나타납니다. |
| `_reviews/YYYY-MM-DD-xxxx.md` | 직접 받은 후기. 하나라도 있으면 영문 홈 후기 칸에 탭이 나타납니다. 이 저장소는 공개이므로 고객 연락처를 넣지 않습니다. |
| `en/review/` | 고객에게 보내는 후기 작성 페이지. 문의 폼과 같은 Formspree로 전송됩니다. |
| `admin/` | 글·후기 관리 페이지. GitHub 열쇠를 넣은 브라우저에서만 올릴 수 있습니다. |
| `assets/blog/` | 인사이트 글 사진 |
| `assets/home/` | 국문·영문 홈이 같이 쓰는 로고와 현장 사진. 홈 코드 안에 사진을 글자(Base64)로 넣지 않고 여기에 파일로 둡니다. |
| `tools/site-check/` | SEO·GEO 기술 점검 도구. 홈페이지에는 올라가지 않습니다. `cd tools/site-check && npm install && npm run check`로 돌리며, 파일은 고치지 않고 결과만 보여 줍니다. 사이트맵 수정일까지 보려면 전체 기록으로 복제해야 합니다. |
| `tools/site-check/live.mjs` | 실제 홈페이지를 열어 저장소와 글이 같은지, 화면이 깨지지 않았는지, 외부 프로필이 열리는지 보는 도구. GitHub Actions의 `live-check`가 매달 1일·15일 새벽과 홈페이지가 새로 올라갈 때마다 돌리고, 결과는 실행 기록에, 화면 사진은 첨부 파일(`shots`)에 남습니다. 기록만 하고 아무것도 고치지 않습니다. |
| `netlify.toml` | Netlify에 자동으로 만들어지는 복사본 주소(interpret-aabconnecting.netlify.app)를 원래 홈페이지로 보냅니다. 홈페이지에는 올라가지 않습니다. |
| `llms.txt` | AI용 사이트 안내 파일. 인사이트 글 목록은 자동으로 들어갑니다. 경력 연차나 서비스가 바뀌면 여기도 같이 고칩니다. |

인사이트 글 머리말: `title`, `description`, `topic`, `image`(선택), `updated`(선택).
후기 머리말: `date`, `rating`, `name`, `role`, `service`, `text`.
