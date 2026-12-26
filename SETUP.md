# Инструкция по работе с Fastify Boilerplate

Boilerplate для быстрого старта проекта на **Fastify 5 + TypeScript + Drizzle + PostgreSQL 18.7 + Redis 8.12**.

---

## Содержание

1. [Для каких приложений подходит](#для-каких-приложений-подходит)
2. [Структура проекта](#структура-проекта)
3. [Быстрый старт (Development)](#быстрый-старт-development)
4. [Работа с окружениями](#работа-с-окружениями)
5. [Первый маршрут](#первый-маршрут)
6. [Миграции](#миграции)
7. [Очередь и расписание](#очередь-и-расписание)
8. [Команды Makefile](#команды-makefile)
9. [Тестирование](#тестирование)
10. [Production-деплой](#production-деплой)
11. [Архитектура Docker](#архитектура-docker)
12. [Конфигурация сервисов](#конфигурация-сервисов)
13. [Без worker](#без-worker)
14. [Troubleshooting](#troubleshooting)

---

## Для каких приложений подходит

- **REST API** для сайта на Vue/Nuxt, мобильного приложения или других сервисов.
- **Небольшие и средние проекты,** где NestJS с его модулями и классами избыточен.
- **Проекты с фоновой работой:** письма, отчёты, обработка файлов, задачи по расписанию.

Для большого проекта с командой удобнее `nestjs-starter-*`: там порядок в коде задаёт сам фреймворк, а здесь — вы. Нужен самый распространённый фреймворк, под который больше всего примеров, — есть `express-starter`, он устроен так же.

---

## Структура проекта

```text
├── docker/
│   └── node.Dockerfile           # Multi-stage: development, build, production
├── docker-compose.yml            # Разработка
├── docker-compose.prod.yml       # Production (сервер, Dokploy)
├── docker-compose.prod.local.yml # Добавка к prod: открытый порт на своей машине
├── src/
│   ├── main.ts                   # Запуск приложения
│   ├── app.ts                    # Маршруты и обработка ошибок
│   ├── worker.ts                 # Запуск worker: задачи и расписание
│   ├── logger.ts                 # Журнал (pino)
│   ├── config/env.ts             # Проверка переменных окружения
│   ├── database/                 # Подключение к базе и таблицы
│   ├── queue/queue.ts            # Очередь BullMQ
│   └── health/                   # /health/live и /health/ready
├── test/                         # Тесты
├── drizzle/                      # Миграции: SQL-файлы и их журнал meta/
├── drizzle.config.ts             # Настройки drizzle-kit
├── scripts/migrate.mjs           # Выполняет миграции
├── ORM-PRISMA.md, ORM-TYPEORM.md # Как заменить Drizzle
├── package.json, package-lock.json
├── tsconfig.json, tsconfig.build.json, eslint.config.js, vitest.config.ts
├── .env.example                  # Готовый .env для разработки
├── .env.docker                   # Docker-переменные, если .env в проекте уже есть
├── .env.production.example       # Пример production-переменных
├── Makefile                      # Все команды
└── README.md / SETUP.md          # Документация
```

---

## Быстрый старт (Development)

### Предварительные требования

- **Docker** и **Docker Compose** >= 2.24
- **Make** и **Git**

Node.js на компьютере не обязателен: всё работает в контейнерах. Он нужен только для подсказок в редакторе.

### Шаг 1. Создание проекта

Официальной команды, которая создаёт проект на Fastify с TypeScript, базой и очередью, нет. Поэтому `package.json` и каркас `src/` лежат в заготовке готовыми: копируете — и проект создан.

```bash
mkdir my-project && cd my-project
rsync -a --exclude .git --exclude .idea --exclude .DS_Store --exclude README.md --exclude SETUP.md \
  --exclude node_modules --exclude dist --exclude 'ORM-*.md' ~/WorkSpace/boilerplates/node/fastify-starter/ ./
```

Поменяйте `"name": "my-project"` в `package.json` на имя своего проекта и выполните `git init`.

### Шаг 2. Настройка .env

```bash
cp .env.example .env
```

Значения для разработки уже готовы. Если порт занят другим проектом, поменяйте его в разделе «Порты Docker».

### Шаг 3. Запуск

```bash
make setup
```

Эта команда:
1. соберёт образ и установит в него зависимости;
2. запустит контейнеры и дождётся их готовности;
3. выполнит миграции.

**Готово!** Проект доступен:
- **Приложение:** http://localhost:3000
- **Проверка состояния:** http://localhost:3000/health/ready
- **pgAdmin:** http://localhost:8080

В pgAdmin при добавлении сервера укажите host `fastify-postgres`, порт `5432`, а логин и пароль — из `.env`.

### Что для чего

| Файл | Зачем | Меняете ли вы его |
|---|---|---|
| `src/app.ts` | маршруты, проверка запросов, обработка ошибок | да: подключаете свои маршруты |
| `src/database/schema.ts` | таблицы | да: описываете их здесь |
| `src/worker.ts` | обработчики очереди и расписание | да |
| `src/config/env.ts` | список переменных `.env` с проверкой при запуске | да: когда добавляете переменную |
| `src/main.ts` | запуск и остановка приложения | редко |
| `src/health/` | `/health/live` — процесс жив, `/health/ready` — база и Redis отвечают. Аналог `/up` в Laravel | редко |
| `src/queue/queue.ts` | подключение к очереди, число повторов | редко |
| `src/logger.ts` | журнал: в разработке — текст, в production — JSON. Токены и cookie скрыты | редко |
| `src/database/database.ts` | подключение к базе: всё, что зависит от Drizzle | нет |
| `scripts/migrate.mjs` | выполняет миграции, один скрипт для разработки и production | нет |

| Пакет | Зачем |
|---|---|
| `fastify`, `@fastify/helmet` | HTTP с журналом запросов, защитные заголовки |
| `zod`, `fastify-type-provider-zod` | проверка данных запроса и настроек |
| `drizzle-orm`, `pg`, `drizzle-kit` | работа с PostgreSQL и миграции |
| `bullmq`, `ioredis` | очередь задач в Redis |
| `pino` | журнал |
| `tsx` | запускает TypeScript в разработке и следит за правками |
| `vitest`, `eslint`, `prettier` | тесты, проверка и оформление кода |

**Нужна Prisma или TypeORM?** Замена описана по шагам, делайте её до первого `make setup`: [ORM-PRISMA.md](ORM-PRISMA.md), [ORM-TYPEORM.md](ORM-TYPEORM.md).

**TypeScript — 6.0.** Седьмая версия уже вышла, но `typescript-eslint` её пока не поддерживает (проверено 26.12.2026).

**`npm audit` показывает 4 предупреждения** — они в `drizzle-kit`, он работает только в разработке и в production-образ не попадает.

---

## Работа с окружениями

### Development

```bash
make up          # Запустить
make down        # Остановить
make logs        # Логи всех сервисов
```

- Код монтируется с хоста. После сохранения файла приложение и worker перезапускаются сами.
- Типы при этом не проверяются: `tsx` просто запускает код. Проверка — `make type-check`, а в production ошибка типов остановит сборку.
- `node_modules` живут в томе Docker, а не в папке проекта. Новый пакет ставьте через `make npm-require PACKAGE=...`. После `git pull` с новыми зависимостями выполните `make npm-install`.
- Чтобы редактор видел типы, выполните на хосте `npm install`.
- Порты PostgreSQL, Redis, pgAdmin и отладчика открыты только для вашей машины.
- После правки `.env` выполните `make up`: контейнеры пересоздадутся с новыми значениями.

**Отладчик.** Приложение запущено с отладчиком на порту 9229. В PhpStorm или WebStorm: Run → Edit Configurations → Attach to Node.js/Chrome, порт 9229.

### Production на своей машине

```bash
cp .env.production.example .env.production
make up-prod
```

- Код собран внутрь образа, лишних пакетов в нём нет, процесс работает не от root.
- Миграции выполняет отдельный контейнер `fastify-migrate` и завершается. Приложение ждёт его.
- Наружу открыт только порт приложения.
- Данные лежат в отдельных томах, с базой разработки они не смешиваются.
- Порт общий с разработкой, поэтому сначала выполните `make down`.

---

## Первый маршрут

Пример: сохранить пользователя и поставить задачу в очередь. Таблица `users` — из раздела [Миграции](#миграции).

1. Создайте `src/users/users.routes.ts`:

```ts
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { users } from '../database/schema.js';

const createUser = z.object({ email: z.email() });

export const usersRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, { db, queue }) => {
  app.post('/', { schema: { body: createUser } }, async (request, reply) => {
    const [user] = await db.insert(users).values(request.body).returning();
    await queue.add('welcome-email', { userId: user!.id });
    return reply.code(201).send(user);
  });
};
```

2. Подключите его в `src/app.ts` рядом с `/health`:

```ts
await app.register(usersRoutes, { prefix: '/users', ...deps });
```

Неверные данные сами превратятся в ответ 422, а любая ошибка в обработчике — в 500 с записью в журнал.

| Laravel | Здесь |
|---|---|
| `routes/api.php` | `src/app.ts` и файлы `*.routes.ts` |
| Form Request | схема Zod |
| `Handler` исключений | обработчик ошибок в `src/app.ts` |
| `config/*.php` и `.env` | `src/config/env.ts` и `.env` |

---

## Миграции

Таблицы меняют только миграции. Команду `drizzle-kit push`, которая подгоняет базу под схему без миграций, не используйте: на рабочей базе она может удалить данные.

1. Опишите или измените таблицу в `src/database/schema.ts` (пустую строку `export {};` удалите):
   ```ts
   import { integer, pgTable, text } from 'drizzle-orm/pg-core';

   export const users = pgTable('users', {
     id: integer().primaryKey().generatedAlwaysAsIdentity(),
     email: text().notNull().unique(),
   });
   ```
2. Создайте миграцию:
   ```bash
   make migration-generate NAME=add_users
   ```
   Drizzle сравнивает схему не с базой, а с прошлой миграцией.
3. Прочитайте SQL-файл в `drizzle/`. Если вы переименовали колонку, `drizzle-kit` спросит, переименование это или новая колонка. От ответа зависит, сохранятся ли данные.
4. Выполните: `make migrate`.

Запросы — через `db`, его получает каждый файл маршрутов:

```ts
await db.select().from(users);
```

| Laravel | Здесь |
|---|---|
| `php artisan make:migration` | `make migration-create NAME=...` |
| — | `make migration-generate NAME=...` |
| `php artisan migrate` | `make migrate` |
| `php artisan migrate:status` | `make migrate-status` |
| `php artisan migrate:rollback` | нет, см. ниже |
| `php artisan migrate:fresh` | `make fresh` |

**Отката нет.** Drizzle не создаёт для миграций обратный шаг, поэтому команды `make rollback` здесь нет. Что делать вместо неё:
- **Миграция ещё только у вас.** Выполните `make migration-drop` и выберите её в списке (курсор уже стоит на последней), исправьте схему, выполните `make fresh` и создайте миграцию заново. Данные в базе разработки пропадут.
- **Миграция уже на сервере или у коллег.** Верните схему к прежнему виду и создайте новую миграцию: она отменит изменения.

**Не удаляйте SQL-файл руками:** запись о нём останется в журнале, и `make migrate` остановится с ошибкой. Для этого есть `make migration-drop`.

---

## Очередь и расписание

**Приложение и worker — один образ, два процесса.** Приложение отвечает на запросы и кладёт задачи в очередь. Worker выполняет их и следит за расписанием. Тяжёлая задача не тормозит запросы.

Планировщик отдельно не нужен. В Laravel `queue:work` и `schedule:work` — два процесса, а здесь одного worker хватает на оба дела.

**Положить задачу в очередь:**

```ts
await queue.add('welcome-email', { userId: user.id });
```

**Выполнить её** — в `handlers` в `src/worker.ts`:

```ts
'welcome-email': async (job) => {
  // работа, данные лежат в job.data
},
```

**Расписание** — там же:

```ts
await queue.upsertJobScheduler('cleanup', { pattern: '0 3 * * *' }, { name: 'cleanup' });
```

Правила:
- **Несколько копий worker.** Очередь раздаст им задачи по одной, расписание тоже не сработает дважды.
- **Убрали задачу из расписания** — удалите её и из Redis: `await queue.removeJobScheduler('cleanup')`. Из кода она исчезнет, а в Redis останется.
- **Задача может выполниться дважды,** например после сбоя. Пишите обработчик так, чтобы повтор не вредил.
- **При ошибке** задача повторяется до трёх раз. Настройка — `defaultJobOptions` в `src/queue/queue.ts`.
- **Время расписания — UTC.** Свой пояс: `{ pattern: '0 9 * * *', tz: 'America/Moncton' }`.

---

## Команды Makefile

`make` или `make help` покажет весь список.

### Управление контейнерами

| Команда | Описание |
|---|---|
| `make setup` | Полная инициализация проекта с нуля |
| `make up` | Запустить контейнеры (Dev) |
| `make up-prod` | Собрать и запустить контейнеры (Prod) |
| `make down` | Остановить контейнеры |
| `make down-prod` | Остановить контейнеры (Prod) |
| `make restart` | Перезапустить контейнеры |
| `make build` | Собрать образы (Dev) |
| `make build-prod` | Собрать образы (Prod) |
| `make rebuild` | Пересобрать образы без кэша (Dev) |
| `make rebuild-prod` | Пересобрать prod образы без кэша |
| `make status` | Статус контейнеров |
| `make status-prod` | Статус контейнеров (Prod) |
| `make clean` | Удалить контейнеры и тома |
| `make clean-all` | Полная очистка (контейнеры, образы, тома) |
| `make dev-reset` | Сброс среды разработки |
| `make clean-prod` | Удалить prod контейнеры и тома |
| `make clean-all-prod` | Полная очистка prod (контейнеры, образы, тома) |
| `make prod-reset` | Сброс prod среды |

### Логи

| Команда | Описание |
|---|---|
| `make logs` | Показать логи всех сервисов |
| `make logs-prod` | Показать логи всех сервисов (Prod) |
| `make logs-app` | Просмотр логов приложения |
| `make logs-app-prod` | Просмотр логов приложения (Prod) |
| `make logs-worker` | Просмотр логов Worker |
| `make logs-worker-prod` | Просмотр логов Worker (Prod) |
| `make logs-migrate-prod` | Просмотр логов миграций (Prod) |
| `make logs-postgres` | Просмотр логов PostgreSQL |
| `make logs-postgres-prod` | Просмотр логов PostgreSQL (Prod) |
| `make logs-redis` | Просмотр логов Redis |
| `make logs-redis-prod` | Просмотр логов Redis (Prod) |
| `make logs-pgadmin` | Просмотр логов pgAdmin |

### Shell-доступ

| Команда | Описание |
|---|---|
| `make shell` | Войти в контейнер приложения |
| `make shell-prod` | Войти в контейнер приложения (Prod) |
| `make shell-worker` | Войти в контейнер Worker |
| `make shell-worker-prod` | Войти в контейнер Worker (Prod) |
| `make shell-postgres` | Подключиться к PostgreSQL CLI |
| `make shell-postgres-prod` | Подключиться к PostgreSQL CLI (Prod) |
| `make shell-redis` | Подключиться к Redis CLI |
| `make shell-redis-prod` | Подключиться к Redis CLI (Prod) |

### Пакеты, миграции и проверки

| Команда | Описание |
|---|---|
| `make npm-install` | Установить NPM зависимости |
| `make npm-require` | Установить пакет (make npm-require PACKAGE=argon2) |
| `make npm-require-dev` | Установить пакет только для разработки (make npm-require-dev PACKAGE=@types/cors) |
| `make npm` | Запустить команду npm (make npm CMD="outdated") |
| `make migrate` | Запустить миграции |
| `make migrate-status` | Показать, какие миграции выполнены |
| `make migration-generate` | Создать миграцию по изменениям в schema.ts (make migration-generate NAME=add_users) |
| `make migration-create` | Создать пустую миграцию (make migration-create NAME=fill_roles) |
| `make migration-drop` | Удалить ещё не выполненную миграцию (спросит какую) |
| `make fresh` | Удалить все таблицы и выполнить миграции заново |
| `make test` | Запустить тесты (Vitest) |
| `make test-coverage` | Запустить тесты с покрытием кода |
| `make lint` | Проверить и исправить код (ESLint) |
| `make format` | Исправить оформление кода (Prettier) |
| `make type-check` | Проверить типы TypeScript |
| `make info` | Показать информацию о проекте |
| `make validate` | Проверить доступность сервисов по HTTP |

---

## Тестирование

```bash
make test          # все тесты: test/ и файлы *.test.ts рядом с кодом
make test-coverage
```

Приложение в тестах собирает `createApp()` без порта, а базу и очередь можно подменить — пример в `test/app.test.ts`. Если тест пишет в настоящую базу, заведите для тестов отдельную.

---

## Production-деплой

Перед деплоем проверьте:
- `DB_PASSWORD` и `REDIS_PASSWORD` длинные и случайные. Пустые compose не примет;
- `stop_grace_period` у worker больше самой долгой задачи. Сейчас это 60 секунд;
- настроены резервные копии тома `postgres-data-prod`.

### Dokploy

1. Создайте сервис типа **Compose** и укажите файл `docker-compose.prod.yml`.
2. Перенесите значения из `.env.production` в **Environment**. `APP_PORT` не нужен: порты наружу не открываются.
3. В **Domains** выберите сервис `fastify-app` и порт `3000`. HTTPS и домен берёт на себя Traefik.
4. Если на сервере несколько проектов из этого boilerplate, включите **Isolated Deployments**: имена сервисов у них одинаковые.

Миграции запускаются при каждом деплое сами.

**Если миграция упала,** новая версия не запустится, а старая к этому моменту уже остановлена: сайт не работает до исправления. Каждая миграция идёт в транзакции, поэтому упавшая не оставляет половину изменений. Посмотрите `make logs-migrate-prod` или логи в Dokploy, исправьте миграцию или верните прошлую версию кода и повторите деплой. Рискованную миграцию сначала проверяйте через `make up-prod`.

---

## Архитектура Docker

```text
                 ┌─────────────┐
                 │   Client    │
                 └──────┬──────┘
                        │ :3000
                 ┌──────▼──────┐  кладёт задачи   ┌────────────┐
                 │     app     │─────────────────►│ Redis 8.12 │
                 │ Fastify HTTP│                  └─────┬──────┘
                 └──────┬──────┘                        │ забирает
                        │                               │ задачи
                 ┌──────▼──────────┐              ┌─────▼──────┐
                 │ PostgreSQL 18.7 │◄─────────────│   worker   │
                 └──────▲──────────┘              │  + cron    │
                        │                         └────────────┘
                 ┌──────┴──────┐
                 │   migrate   │  один раз перед запуском (prod)
                 └─────────────┘
```

Отдельного веб-сервера нет: Node сам отвечает по HTTP.

---

## Конфигурация сервисов

- **Приложение** (`fastify-app`). Готовность проверяется по `/health/ready`.
- **Worker** (`fastify-worker`). HTTP у него нет, поэтому нет и проверки: если процесс упадёт, Docker перезапустит контейнер.
- **Миграции** (`fastify-migrate`). Только production. Статус `Exited (0)` для него нормальный.
- **PostgreSQL.** Данные в томе `postgres-data`, в production — `postgres-data-prod`.
- **Redis.** Сохраняет данные на диск. Режим `noeviction`: если память кончится, Redis откажет в записи, но не выбросит задачи.
- **pgAdmin.** Только разработка.

Остановка: по сигналу Docker приложение доделывает начатые запросы и закрывает соединения. Worker не берёт новые задачи и заканчивает начатую.

---

## Без worker

Если фоновых задач и расписания в проекте нет:

1. Удалите `src/worker.ts` и команду `dev:worker` из `package.json`.
2. Удалите сервис `fastify-worker` из `docker-compose.yml` и `docker-compose.prod.yml`.
3. В `Makefile` уберите `$(WORKER_SERVICE)` из команды `npm-install`.

Redis оставьте: он пригодится для кэша и сессий, и его проверяет `/health/ready`.

---

## Troubleshooting

### Приложение не открывается
- `make status`, затем `make logs-app`. Ошибка в коде будет там.
- `Ошибка в переменных окружения` — в `.env` нет переменной, она названа в сообщении.
- `port is already allocated` — порт занят. Поменяйте его в `.env`.

### `password authentication failed`
PostgreSQL запоминает пароль при первом запуске. Если поменяли `DB_PASSWORD` позже, верните прежний или удалите данные: `make clean`, затем `make setup`.

### `Cannot find module` после установки пакета
Пакет поставлен на хосте, а в контейнере его нет: `make npm-install`.

### Задачи не выполняются
- `make logs-worker`.
- `Нет обработчика для задачи` — имя в `queue.add` и в `handlers` должно совпадать.

### `relation "..." does not exist`
Миграции не выполнены: `make migrate`.
