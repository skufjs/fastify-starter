# Fastify Boilerplate (Fastify + Drizzle + PostgreSQL + Redis)

Универсальный boilerplate для проектов на **Fastify** с базой PostgreSQL, очередью задач и расписанием в Docker-окружении.

## 🚀 Основные возможности

*   **Современный стек:**
    *   **Node.js 24 LTS**, **Fastify 5** и **TypeScript** — приложение само отвечает по HTTP, отдельный веб-сервер не нужен.
    *   **Drizzle** — таблицы на TypeScript, запросы похожи на SQL. Вместо него можно взять [Prisma](ORM-PRISMA.md) или [TypeORM](ORM-TYPEORM.md).
    *   **PostgreSQL 18.7** — основная база данных, структура меняется только миграциями.
    *   **Redis 8.12** — очередь задач BullMQ.
*   **Worker:** отдельный процесс для очереди и расписания, чтобы тяжёлые задачи не тормозили запросы.
*   **Разделение окружений:** **Development** (правки кода применяются сразу, pgAdmin, отладчик) и **Production** (multi-stage сборка, только рабочие зависимости, запуск не от root).
*   **Миграции отдельным шагом:** в production выполняются один раз перед запуском новой версии.
*   **Корректная остановка:** начатая задача доделывается, соединения закрываются.
*   **Инструменты разработки:** pgAdmin 4, отладчик, Makefile для всех операций.

## 📂 Структура проекта

*   `src/` — каркас: маршруты, база, очередь, worker, проверка состояния.
*   `drizzle/` — миграции.
*   `docker/node.Dockerfile` — образы для разработки и production.
*   `docker-compose.yml` — разработка.
*   `docker-compose.prod.yml` — production на сервере.
*   `docker-compose.prod.local.yml` — добавка для запуска production на своей машине.
*   `Makefile` — главный пульт управления проектом.

Это не готовое приложение, а каркас: скопируйте его в новую папку и пишите свой код.

## 🛠 Быстрый старт (Development)

1.  Скопируйте файлы в новую папку — шаг 1 в [SETUP.md](SETUP.md).
2.  Настройте окружение и запустите:
    ```bash
    cp .env.example .env
    make setup
    ```

Node.js на компьютере не нужен.

## 💻 Основные команды (Makefile)

*   `make up` / `make down` — запустить и остановить проект.
*   `make up-prod` — запустить production локально.
*   `make npm-require PACKAGE=dayjs` — установить пакет.
*   `make migration-generate NAME=add_users` — создать миграцию по изменениям в schema.ts.
*   `make migrate` — выполнить миграции.
*   `make test`, `make lint` — тесты и проверка кода.
*   `make logs-app`, `make logs-worker` — логи.
*   `make shell` — войти в контейнер приложения.
*   `make validate` — проверить, что всё отвечает.
*   `make help` — все команды.

## 🔗 Доступы (Default)

*   **Приложение:** [http://localhost:3000](http://localhost:3000)
*   **Проверка состояния:** [http://localhost:3000/health/ready](http://localhost:3000/health/ready)
*   **pgAdmin:** [http://localhost:8080](http://localhost:8080) — `admin@example.com` / `admin`
*   **PostgreSQL:** `localhost:5432` — `postgres` / `password`
*   **Redis:** `localhost:6379` — пароль `password`
*   **Отладчик:** `localhost:9229`

---
*Подробная инструкция по установке и настройке находится в [SETUP.md](SETUP.md).*
