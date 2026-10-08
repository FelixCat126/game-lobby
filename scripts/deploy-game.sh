#!/bin/bash
# 部署 game.cider-bar.com：整目录原子换新，只保留最新制品（不保留历史文件）
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE='watchfinder-prod'
BASE='/var/www/game.cider-bar.com'

# 1) 最新制品打包上传并解到 site.new（COPYFILE_DISABLE=1 排除 macOS ._ 元数据）
COPYFILE_DISABLE=1 tar czf - index.html favicon.svg share-card.svg src | ssh "$REMOTE" "rm -rf $BASE/site.new && mkdir -p $BASE/site.new && tar xzf - -C $BASE/site.new"

# 2) 原子切换：site → site.old，site.new → site，删除旧目录
ssh "$REMOTE" "rm -rf $BASE/site.old && if [ -d $BASE/site ]; then mv $BASE/site $BASE/site.old; fi && mv $BASE/site.new $BASE/site && rm -rf $BASE/site.old"

echo DEPLOY_DONE
