.PHONY: setup dev check test docker-up docker-down

setup:
	bun install

dev:
	bun run dev

check:
	bun run check

test:
	bun run test:e2e

docker-up:
	bun run docker:up

docker-down:
	bun run docker:down
