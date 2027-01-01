SRC_DIR := src
OUT_DIR := out
SOURCES := $(wildcard $(SRC_DIR)/*.md)
OUTPUTS := $(patsubst $(SRC_DIR)/%.md,$(OUT_DIR)/%.html,$(SOURCES))

.PHONY: all deps check lint build test coverage package clean ci help serve

all: ci

deps: node_modules

node_modules: package-lock.json
	npm ci
	@touch node_modules

$(OUT_DIR):
	mkdir -p $(OUT_DIR)

build: $(OUTPUTS)

$(OUT_DIR)/%.html: $(SRC_DIR)/%.md package-lock.json | $(OUT_DIR) node_modules
	npm run --silent build -- $< $@

test: build
	npm test --silent

coverage: build
	npx c8 --include=tools/config.js --include=tools/server.js --all --reporter=text --reporter=html --reporter=lcov npm test

check:
	npm ls --all

ci: clean deps check test package

serve: build ## run the site as a service (settings from the environment)
	node tools/server.js

clean:
	rm -rf $(OUT_DIR) *.tgz

package: test
	npm pack
