# 이 저장소를 고칠 때

- 홈페이지 파일을 고쳤으면 main에 합치기 전에 항상 점검 도구를 돌립니다: `cd tools/site-check && npm install && npm run check`. 요청받은 부분이 아니어도 결과에 나온 문제는 대표에게 알립니다.
- 구조화 데이터를 추가할 때는 같은 종류(Person, ProfessionalService 등)가 그 페이지에 이미 있는지 먼저 보고, 있으면 그 블록을 고칩니다. 조민선 대표의 Person은 모든 페이지에서 `@id`를 `https://aabconnecting.com/en/#minsun-cho`로 씁니다.
- 사진은 `assets/` 아래 파일로 넣습니다. 코드 안에 Base64로 넣지 않습니다.
- 페이지 내용을 바꾸면 `sitemap.xml`의 그 페이지 `lastmod`도 바꿉니다. 페이지를 새로 만들면 `sitemap.xml`과 `llms.txt`에도 넣습니다.
- `k-beauty-live-host.html`과 `k-beauty-live-host/index.html`은 같은 페이지라 둘 다 고칩니다.
- 화면 글, 제목, 디자인은 대표의 확인을 받고 바꿉니다. 영문 경력 표기는 "10th year", 국문은 "10년차"입니다.
- 이 저장소는 공개입니다. 고객 이름, 연락처, 요율은 넣지 않습니다.
