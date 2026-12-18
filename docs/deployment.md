# Запуск и развёртывание

## Требования
- Python 3.12 или 3.13 (64-bit), Node.js 22+.
- Для запуска используется готовый `credit_ml_v2/model.cbm`; обучение не требуется.
- Для реальной генерации — действующий ключ GigaChat API.

## Локальный запуск
Клонируйте репозиторий и перейдите в его корень:
```bash
git clone https://github.com/Imandreich/credit-rejection-explainer-v2.git
cd credit-rejection-explainer-v2
```
Windows (PowerShell):
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe run.py --open
```
Для Python 3.13 замените номер версии. Альтернативный запуск: `start.cmd` из корня.
Linux/macOS:
```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
cp .env.example .env
.venv/bin/python run.py
```
В настройках `.env` укажите ключ, если используете GigaChat. Откройте http://127.0.0.1:3641/. Внутренний ML-сервис слушает 127.0.0.1:8001. Для остановки обеих служб нажмите Ctrl+C.

## Переменные окружения
| Имя | Значение / назначение |
|---|---|
| GIGACHAT_MODE | real либо mock (локальные формулировки) |
| GIGACHAT_AUTH_KEY | Ключ Basic Base64 без префикса Basic; не коммитить |
| GIGACHAT_MODEL | GigaChat-2 |
| GIGACHAT_SCOPE | GIGACHAT_API_PERS или разрешённый аккаунтом scope |
| GIGACHAT_CA_BUNDLE_FILE | ./gigachat-root.pem |
| PORT | 3641 локально; предоставляется Render |
| ML_PORT | 8001 |
| NEYASNO_DATA_DIR | Необязательный абсолютный путь к хранилищу |
| NEYASNO_HOSTED | 1 для размещённого сервиса; Dockerfile устанавливает автоматически |
| NEYASNO_DEMO_PASSWORD | Пароль доступа, не короче 16 символов (техническое имя переменной) |
| RENDER_EXTERNAL_URL | Публичный HTTPS-адрес, предоставляется Render; вне Render — NEYASNO_PUBLIC_URL |

`ML_INTERNAL_TOKEN` генерируется run.py. Отсутствие токена GigaChat отключает генерацию; локальный разбор по модели остаётся доступен. `ML_DEMO_THRESHOLD` не задавайте: по умолчанию решение банка не рассчитывается. Файл `.env` исключён из Git и Docker-контекста. Публичный CA не является секретным ключом.

## Пересборка фронтенда
Готовый `frontend/public/site.js` включён в репозиторий. При изменении React, схемы или вариантов анкеты:
```bash
cd frontend
npm ci
npm run build
cd ..
```

## Render (Docker)
1. Создайте Web Service из этого репозитория, выберите нужную ветку, runtime Docker, Dockerfile в корне.
2. Установите перечисленные выше переменные GigaChat и пароль доступа. Не публикуйте секреты в GitHub.
3. Health Check Path: `/healthz`. Render задаёт `PORT` и `RENDER_EXTERNAL_URL` автоматически.
4. После запуска откройте URL сервиса; логин `demo`, пароль — из настроек. Проверьте отправку обезличенной анкеты и получение результата.
5. JSON сохраняются в файловой системе экземпляра. Без постоянного диска не гарантируется сохранение после перезапуска. При наличии постоянного диска задайте `NEYASNO_DATA_DIR` в его доступную для записи папку.

Dockerfile запускает обе службы в одном контейнере без root. ML недоступен из интернета.

## Проверка и диагностика
- `GET /healthz` — ответ веб-сервера `ok`; это не проверка GigaChat.
- `GET http://127.0.0.1:8001/health` — ответ внутреннего ML после загрузки модели.
- `python run.py --test` — автоматические тесты с реальным CatBoost и без внешнего GigaChat.
- `node backend/check-gigachat.mjs` — отдельная проверка API с действующим ключом, расходует токены.
- При недоступности модели ответы сохраняются, расчёт доступен для повтора. При ошибке GigaChat используются локальные формулировки.
- При отсутствии запуска проверьте версии, порты, зависимости, журнал Render и настройки окружения.

Рабочий адрес: https://neyasno-gpt67.onrender.com/ . Изменение ветки в GitHub самостоятельно не изменяет настройки действующего сервиса Render.
