#!/bin/bash
set -e

# Load environment variables from .env file
if [ -f .env ]; then
  export $(grep -v '^#' .env | grep -v '^$' | xargs)
else
  echo "Error: .env file not found. Run from project root."
  exit 1
fi

# Validate required variables
: "${VITE_SUPABASE_URL:?Error: VITE_SUPABASE_URL is not set in .env}"
: "${VITE_SUPABASE_PUBLISHABLE_KEY:?Error: VITE_SUPABASE_PUBLISHABLE_KEY is not set in .env}"
: "${SUPABASE_URL:?Error: SUPABASE_URL is not set in .env}"
: "${SUPABASE_SECRET_KEY:?Error: SUPABASE_SECRET_KEY is not set in .env}"

VITE_APP_URL="${VITE_APP_URL:-https://dev.easyfreeresume.com}"
VITE_ENABLE_EXPLICIT_ADS="${VITE_ENABLE_EXPLICIT_ADS:-true}"
VITE_AFFILIATE_JOB_SEARCH_ENABLED="${VITE_AFFILIATE_JOB_SEARCH_ENABLED:-true}"
VITE_AFFILIATE_RESUME_REVIEW_ENABLED="${VITE_AFFILIATE_RESUME_REVIEW_ENABLED:-false}"
VITE_AFFILIATE_RESUME_REVIEW_URL="${VITE_AFFILIATE_RESUME_REVIEW_URL:-}"
VITE_POSTHOG_KEY="${VITE_POSTHOG_KEY:-}"
VITE_POSTHOG_HOST="${VITE_POSTHOG_HOST:-}"
VITE_TURNSTILE_SITE_KEY="${VITE_TURNSTILE_SITE_KEY:-}"

# Registry
REGISTRY="europe-west2-docker.pkg.dev/uk-vm-00001/resume-builder"
IMAGE_NAME="easyfreeresume-app"
TAG="dev"

echo "Building DEV Docker image..."
echo "  VITE_APP_URL: $VITE_APP_URL"
echo "  VITE_SUPABASE_URL: $VITE_SUPABASE_URL"
echo "  VITE_ENABLE_EXPLICIT_ADS: $VITE_ENABLE_EXPLICIT_ADS"
echo "  VITE_AFFILIATE_JOB_SEARCH_ENABLED: $VITE_AFFILIATE_JOB_SEARCH_ENABLED"
echo "  VITE_AFFILIATE_RESUME_REVIEW_ENABLED: $VITE_AFFILIATE_RESUME_REVIEW_ENABLED"
# Report presence only — never the value. ${VAR:-default} expands to the VALUE
# when set, so the obvious one-liner leaks the key into the build log.
if [ -n "$VITE_POSTHOG_KEY" ]; then
  echo "  VITE_POSTHOG_KEY: set"
else
  echo "  VITE_POSTHOG_KEY: (unset - analytics disabled)"
fi
if [ -n "$VITE_TURNSTILE_SITE_KEY" ]; then
  echo "  VITE_TURNSTILE_SITE_KEY: set"
else
  echo "  VITE_TURNSTILE_SITE_KEY: (unset - Turnstile skipped)"
fi

docker build  --no-cache \
  --build-arg VITE_SUPABASE_URL="$VITE_SUPABASE_URL" \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY="$VITE_SUPABASE_PUBLISHABLE_KEY" \
  --build-arg VITE_APP_URL="$VITE_APP_URL" \
  --build-arg VITE_ENABLE_EXPLICIT_ADS="$VITE_ENABLE_EXPLICIT_ADS" \
  --build-arg VITE_AFFILIATE_JOB_SEARCH_ENABLED="$VITE_AFFILIATE_JOB_SEARCH_ENABLED" \
  --build-arg VITE_AFFILIATE_RESUME_REVIEW_ENABLED="$VITE_AFFILIATE_RESUME_REVIEW_ENABLED" \
  --build-arg VITE_AFFILIATE_RESUME_REVIEW_URL="$VITE_AFFILIATE_RESUME_REVIEW_URL" \
  --build-arg VITE_POSTHOG_KEY="$VITE_POSTHOG_KEY" \
  --build-arg VITE_POSTHOG_HOST="$VITE_POSTHOG_HOST" \
  --build-arg VITE_TURNSTILE_SITE_KEY="$VITE_TURNSTILE_SITE_KEY" \
  -t "$IMAGE_NAME:$TAG" \
  .

echo "Tagging for registry..."
docker tag "$IMAGE_NAME:$TAG" "$REGISTRY/$IMAGE_NAME:$TAG"

echo ""
echo "Build complete!"
echo "To push: docker push $REGISTRY/$IMAGE_NAME:$TAG"
echo ""
echo "To test locally:"
echo "  docker run -p 5000:5000 \\"
echo "    -e SUPABASE_URL=$SUPABASE_URL \\"
echo "    -e SUPABASE_SECRET_KEY=$SUPABASE_SECRET_KEY \\"
echo "    -e ADZUNA_APP_ID=\$ADZUNA_APP_ID \\"
echo "    -e ADZUNA_APP_KEY=\$ADZUNA_APP_KEY \\"
echo "    $IMAGE_NAME:$TAG"
echo "  (leave JOBS_PSEO_ENABLED unset: job SEO pages stay off, see ADR-0001)"
