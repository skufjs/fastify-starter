# Prisma вместо Drizzle

Как заменить Drizzle на **Prisma 7** в проекте из `fastify-starter`. Проверено запуском 26.12.2026: разработка, миграции, production.

1. [Когда делать замену](#когда-делать-замену)
2. [Чем отличается от Drizzle](#чем-отличается-от-drizzle)
3. [Шаги замены](#шаги-замены)
4. [Первая таблица и первый маршрут](#первая-таблица-и-первый-маршрут)
5. [Миграции каждый день](#миграции-каждый-день)
6. [Связи и транзакции](#связи-и-транзакции)
7. [Production](#production)
8. [Если что-то не работает](#если-что-то-не-работает)

## Когда делать замену

**В новом проекте, до первого `make setup`:** скопируйте заготовку (шаг 1 в [SETUP.md](SETUP.md)), выполните шаги отсюда и только потом настраивайте `.env` и запускайте. Если таблицы уже созданы через Drizzle, это не замена, а перенос данных — здесь он не описан.

Всё, что зависит от базы, в заготовке собрано в `src/database/`. Поэтому `src/app.ts`, очередь, проверка состояния и тесты не меняются.

## Чем отличается от Drizzle

| | Drizzle (в заготовке) | Prisma | TypeORM |
|---|---|---|---|
| Где описаны таблицы | `schema.ts`, TypeScript | `schema.prisma`, свой язык | классы с декораторами |
| Похоже в Laravel на | Query Builder | Eloquent по удобству, но без моделей-классов | Eloquent, вариант с классами |
| Запрос | `db.select().from(users)` | `db.user.findMany()` | `db.getRepository(User).find()` |
| Откат миграции | нет | нет | есть, `make rollback` |
| Отдельная генерация кода | нет | да, `prisma generate` | нет |

## Шаги замены

### Шаг 1. Пакеты

Нужен Node.js 24 на компьютере. Если его нет, выполните те же команды в контейнере:

```bash
docker run --rm -it -v "$PWD":/app -w /app node:24.24.0-trixie-slim bash
```

```bash
npm uninstall drizzle-orm drizzle-kit pg @types/pg
npm install @prisma/client@7 @prisma/adapter-pg@7
npm install --save-dev prisma@7
```

| Пакет | Зачем |
|---|---|
| `@prisma/client` | запросы к базе |
| `@prisma/adapter-pg` | связь Prisma с PostgreSQL |
| `prisma` | команды: миграции и генерация клиента |

**Версию 7 указывайте явно.** Без номера `npm install prisma` ставит версию 8, а в ней другой набор команд: `prisma migrate` и `prisma generate` нет. Все три пакета должны быть одной старшей версии.

### Шаг 2. Удалите файлы Drizzle

```bash
rm -r drizzle drizzle.config.ts scripts src/database/schema.ts
```

### Шаг 3. Схема и настройки Prisma

Создайте файл `prisma/schema.prisma`:

```prisma
// Таблицы проекта. После правки: make migration-generate NAME=... и make migrate

generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}
```

Создайте файл `prisma7.config.ts`:

```ts
import { defineConfig } from 'prisma/config';

const { DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME, DB_PASSWORD } = process.env;

/**
 * Только для команд Prisma (миграции, генерация клиента). Само приложение
 * этот файл не использует. Адрес базы собираем из тех же переменных DB_*.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    url: `postgresql://${encodeURIComponent(DB_USERNAME ?? '')}:${encodeURIComponent(DB_PASSWORD ?? '')}@${DB_HOST}:${DB_PORT ?? 5432}/${DB_DATABASE}`,
  },
});
```

Во многих примерах в интернете адрес базы лежит в `DATABASE_URL`. Здесь он не нужен: переменные `DB_*` общие для приложения, Docker и Prisma.

### Шаг 4. Подключение к базе

Замените целиком файл `src/database/database.ts`:

```ts
import { PrismaPg } from '@prisma/adapter-pg';
import type { Env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

// Всё, что зависит от Prisma, собрано здесь: остальной код вызывает эти функции

/** Подключение к базе. Само соединение откроется при первом запросе. */
export function createDatabase(env: Env) {
  return new PrismaClient({
    adapter: new PrismaPg({
      host: env.DB_HOST,
      port: env.DB_PORT,
      database: env.DB_DATABASE,
      user: env.DB_USERNAME,
      password: env.DB_PASSWORD,
    }),
  });
}

export type Database = PrismaClient;

/** Проверка связи для /health/ready. */
export async function pingDatabase(db: Database) {
  await db.$queryRaw`SELECT 1`;
}

/** Закрыть соединения при остановке. */
export async function closeDatabase(db: Database) {
  await db.$disconnect();
}
```

Папку `src/generated/` создаёт команда `prisma generate`. До шага 8 редактор будет подчёркивать этот импорт — так и должно быть.

### Шаг 5. Не хранить сгенерированный код в git

```bash
printf '\n# Клиент Prisma: создаётся командой prisma generate\n/src/generated/\n' >> .gitignore
printf '\n# Клиент Prisma создаётся внутри образа\nsrc/generated/\n' >> .dockerignore
echo 'src/generated/' >> .prettierignore
```

В `eslint.config.js` в строке `ignores` замените `'drizzle/'` на `'src/generated/'`, а в `tsconfig.json` в строке `include` — `"drizzle.config.ts"` на `"prisma7.config.ts"`.

### Шаг 6. Docker

Prisma нужны две вещи: библиотека `openssl` для команд и генерация клиента при сборке. А миграции в production выполняет отдельный образ, чтобы команды Prisma не попадали в приложение.

Замените целиком файл `docker/node.Dockerfile`:

```dockerfile
# ==============================================================================
# Многоэтапный образ Node.js для Fastify — Node 24 LTS (Debian slim)
# ==============================================================================
# Context: корень проекта (.)
# Stages:
#   node-base    — общая база: рабочая папка, пользователь, порт
#   development  — dev-среда: все зависимости, код монтируется с хоста
#   build        — генерация клиента Prisma и компиляция TypeScript в dist/
#   migrate      — prod-миграции: CLI Prisma и папка prisma/
#   production   — prod-образ: dist/ и только рабочие зависимости
#
# Почему slim, а не alpine: часть пакетов Node с нативным кодом не имеет
# готовых сборок под Alpine (musl) и ломается или собирается из исходников.
# ==============================================================================

FROM node:24.24.0-trixie-slim AS node-base

WORKDIR /app
RUN chown node:node /app
USER node

EXPOSE 3000

# ==============================================================================
# База для стадий, где нужен CLI Prisma: ему требуется openssl.
# Самому приложению он не нужен
# ==============================================================================
FROM node-base AS prisma-base

USER root
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
USER node

# ==============================================================================
# Development образ: код приходит с хоста, node_modules живут в томе
# ==============================================================================
FROM prisma-base AS development

ENV NODE_ENV=development

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci

# 9229 — отладчик Node
EXPOSE 9229

CMD ["npm", "run", "dev"]

# ==============================================================================
# Сборка: TypeScript -> dist/
# ==============================================================================
FROM prisma-base AS build

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci

COPY --chown=node:node . ./
# Сгенерированный клиент не хранится в git, поэтому создаём его до сборки
RUN npx prisma generate && npm run build

# ==============================================================================
# Миграции в production: одноразовый контейнер, в образ приложения не попадает
# ==============================================================================
FROM build AS migrate

CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

# ==============================================================================
# Production образ: один на приложение и worker
# ==============================================================================
FROM node-base AS production

ENV NODE_ENV=production

# Только рабочие зависимости: без TypeScript, тестов и линтера.
# @prisma/client числит prisma и typescript необязательными соседями, и одного
# --omit=dev мало: npm их оставляет. Поэтому убираем devDependencies и чистим ещё раз
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev \
    && npm pkg delete devDependencies \
    && npm prune \
    && npm cache clean --force

COPY --chown=node:node --from=build /app/dist ./dist

# node напрямую, а не через npm: иначе сигнал остановки не дойдёт до приложения
CMD ["node", "dist/main.js"]
```

В `docker-compose.prod.yml` в сервисе `fastify-migrate` замените строку `image: fastify-app:latest` на:

```yaml
    build:
      context: .
      dockerfile: docker/node.Dockerfile
      target: migrate
    image: fastify-app:migrate
```

и удалите из него строку `command: [ "node", "scripts/migrate.mjs" ]`: нужная команда уже есть в образе. `docker-compose.yml` не меняется.

### Шаг 7. Makefile

> В `Makefile` отступы — это символы Tab, а не пробелы. Если после вставки `make` пишет `missing separator`, проверьте отступы.

1. В начале замените комментарий и строку `DRIZZLE = ...` на:

```makefile
# Команды Prisma внутри контейнера приложения
PRISMA = $(COMPOSE) exec $(APP_SERVICE) npx prisma
```

2. В `.PHONY` замените `migration-create migration-drop fresh` на `prisma-generate migrate-resolve-prod fresh`.

3. В `check-files` замените строку с `drizzle.config.ts` на:

```makefile
	@test -f prisma/schema.prisma || (printf "$(RED)✗ prisma/schema.prisma не найден$(NC)\n" && exit 1)
```

4. В `setup` после строки `$(COMPOSE) build` добавьте генерацию клиента: без него приложение не запустится.

```makefile
	$(COMPOSE) run --rm --no-deps $(APP_SERVICE) npx prisma generate
```

5. Весь раздел от `# --- Миграции ---` до `# --- Тесты ---` замените на:

```makefile
# --- Миграции ---

migrate: ## Запустить миграции и обновить клиент Prisma
	$(PRISMA) migrate deploy
	$(PRISMA) generate

migrate-status: ## Показать, какие миграции не выполнены
	@$(PRISMA) migrate status || true

migration-generate: ## Создать миграцию по изменениям в schema.prisma (make migration-generate NAME=add_users)
	@test -n "$(NAME)" || (printf "$(RED)✗ Укажите имя: make migration-generate NAME=add_users$(NC)\n" && exit 1)
	$(PRISMA) migrate dev --create-only --name $(NAME)
	$(PRISMA) generate

prisma-generate: ## Обновить клиент Prisma по schema.prisma
	$(PRISMA) generate

migrate-resolve-prod: ## Отметить упавшую миграцию отменённой (Prod) (make migrate-resolve-prod NAME=20261226120000_add_users)
	@test -n "$(NAME)" || (printf "$(RED)✗ Укажите имя папки миграции: make migrate-resolve-prod NAME=...$(NC)\n" && exit 1)
	$(COMPOSE_PROD) run --rm $(MIGRATE_SERVICE) node_modules/.bin/prisma migrate resolve --rolled-back $(NAME)

fresh: ## Удалить все таблицы и выполнить миграции заново
	$(PRISMA) migrate reset --force
	$(PRISMA) generate

```

### Шаг 8. Запуск

```bash
cp .env.example .env
make setup
make validate
```

## Первая таблица и первый маршрут

1. Добавьте модель в конец `prisma/schema.prisma`:

```prisma
model User {
  id    Int    @id @default(autoincrement())
  email String @unique

  @@map("users")
}
```

`User` — имя в коде, `users` — имя таблицы. Без `@@map` таблица называлась бы `User`.

2. Создайте миграцию, прочитайте её в `prisma/migrations/` и выполните:

```bash
make migration-generate NAME=add_users
make migrate
```

3. Создайте файл `src/users/users.routes.ts`:

```ts
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { Prisma } from '../generated/prisma/client.js';

const createUser = z.object({ email: z.email() });

export const usersRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, { db, queue }) => {
  app.get('/', () => db.user.findMany());

  app.post('/', { schema: { body: createUser } }, async (request, reply) => {
    const data = request.body;
    try {
      const user = await db.user.create({ data });
      await queue.add('welcome-email', { userId: user.id });
      return reply.code(201).send(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return reply.code(409).send({ message: 'Такой email уже есть' });
      }
      throw error;
    }
  });
};
```

`P2002` — код Prisma для нарушения уникальности. Другие коды: `P2025` — запись не найдена, `P2003` — нарушена связь между таблицами.

4. Подключите маршруты в `src/app.ts` рядом с `/health`:

```ts
await app.register(usersRoutes, { prefix: '/users', ...deps });
```

и импорт в начале файла:

```ts
import { usersRoutes } from './users/users.routes.js';
```

5. Проверьте:

```bash
curl -H 'Content-Type: application/json' -d '{"email":"anna@example.com"}' http://localhost:3000/users
curl http://localhost:3000/users
```

Задача `welcome-email` попадёт в очередь, но обработчика для неё ещё нет: в `make logs-worker` будет ошибка, пока вы его не добавите. Как это сделать — в разделе «Очередь и расписание» в [SETUP.md](SETUP.md).

| Eloquent | Prisma |
|---|---|
| `User::all()` | `db.user.findMany()` |
| `User::find($id)` | `db.user.findUnique({ where: { id } })` |
| `User::findOrFail($id)` | `db.user.findUniqueOrThrow({ where: { id } })` |
| `User::where('email', $x)->first()` | `db.user.findFirst({ where: { email: x } })` |
| `User::create([...])` | `db.user.create({ data: { ... } })` |
| `$user->update([...])` | `db.user.update({ where: { id }, data: { ... } })` |
| `$user->delete()` | `db.user.delete({ where: { id } })` |
| `->orderBy('id')->skip(20)->take(10)` | `{ orderBy: { id: 'asc' }, skip: 20, take: 10 }` |

## Миграции каждый день

1. Измените модель в `prisma/schema.prisma`.
2. `make migration-generate NAME=...` — создаст SQL-файл и обновит типы.
3. Прочитайте SQL. **Переименование колонки** Prisma оформляет как удаление и создание новой, и данные в ней пропадут. Замените эти строки на `ALTER TABLE ... RENAME COLUMN ... TO ...`.
4. `make migrate`.

| Laravel | Здесь |
|---|---|
| `php artisan make:migration` | `make migration-generate NAME=...`. Если схема не менялась, создаст пустую миграцию |
| `php artisan migrate` | `make migrate` |
| `php artisan migrate:status` | `make migrate-status` |
| `php artisan migrate:rollback` | нет, см. ниже |
| `php artisan migrate:fresh` | `make fresh` |

**Отката нет.**
- **Миграция ещё только у вас.** Удалите её папку из `prisma/migrations/`, исправьте схему, выполните `make fresh` и создайте миграцию заново. Данные в базе разработки пропадут.
- **Миграция уже на сервере или у коллег.** Верните схему к прежнему виду и создайте новую миграцию: она отменит изменения.

**После `git pull`** выполните `make migrate`: команда заодно обновит клиент. **Не используйте `prisma db push`:** она меняет базу без миграций и на рабочей базе может удалить данные.

## Связи и транзакции

Один пользователь — много статей. В `prisma/schema.prisma` замените модель `User` и добавьте `Post`:

```prisma
model User {
  id    Int    @id @default(autoincrement())
  email String @unique
  posts Post[]

  @@map("users")
}

model Post {
  id     Int    @id @default(autoincrement())
  title  String
  userId Int    @map("user_id")
  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("posts")
}
```

В таблице появится только `user_id`. Поля `posts` и `user` нужны для запросов.

```ts
// Как User::with('posts')->get(): без проблемы N+1
const users = await db.user.findMany({ include: { posts: true } });

// Как DB::transaction(): либо сохранится всё, либо ничего
await db.$transaction(async (tx) => {
  const user = await tx.user.create({ data: { email: 'ivan@example.com' } });
  await tx.post.create({ data: { title: 'Привет', userId: user.id } });
});
```

Внутри транзакции пишите `tx`, а не `db`: запрос через `db` выполнится отдельно и не отменится.

## Production

```bash
cp .env.production.example .env.production
make up-prod
```

Клиент создаётся при сборке образа, миграции выполняет контейнер `fastify-migrate`, приложение ждёт его. В Dokploy всё как в [SETUP.md](SETUP.md).

**Если миграция упала,** Prisma запомнит это и не пойдёт дальше (ошибка `P3009`), даже когда вы исправите файл. Сначала отметьте миграцию отменённой, потом повторите деплой:

```bash
make migrate-resolve-prod NAME=20261226120000_add_users
```

На сервере выполните то же в контейнере миграций: `node_modules/.bin/prisma migrate resolve --rolled-back ИМЯ`.

## Если что-то не работает

- **`Cannot find module '../generated/prisma/client.js'`** — клиент не создан: `make prisma-generate`. Если приложение из-за этого не запускается, выполните `make setup`.
- **В коде нет новой модели или поля** — то же самое: `make prisma-generate`.
- **Команды `migrate` или `generate` не существует** — установлена Prisma 8. Проверьте `npm ls prisma`, повторите шаг 1.
- **`The table ... does not exist`** — миграции не выполнены: `make migrate`.
- **`Drift detected`** — базу меняли мимо миграций. В разработке помогает `make fresh`, данные при этом пропадут.
