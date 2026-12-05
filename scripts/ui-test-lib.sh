#!/bin/sh
run_tests() {
  xcodebuild test-without-building \
    -project example/ios/SvelteHost.xcodeproj \
    -scheme SvelteHost \
    -destination "id=$SIMULATOR_UDID" \
    -derivedDataPath build/derived \
    "$@"
}

enumerate_tests() {
  rm -f build/tests.json
  run_tests \
    -enumerate-tests \
    -test-enumeration-style flat \
    -test-enumeration-format json \
    -test-enumeration-output-path build/tests.json > build/enumerate.log
}

ui_test_workers() {
  cores=$(sysctl -n hw.ncpu)
  gigabytes=$(($(sysctl -n hw.memsize) / 1073741824))
  workers=$((gigabytes / 3))
  [ "$workers" -le "$cores" ] || workers=$cores
  [ "$workers" -ge 2 ] || workers=2
  if [ "${GITHUB_ACTIONS:-}" != true ]; then
    limit=${UI_TEST_WORKERS:-4}
    [ "$workers" -le "$limit" ] || workers=$limit
  fi
  echo "This machine has $cores cores and $gigabytes GB of memory, so the UI tests run on $workers simulators."
}

run_separately() {
  udid=$(SIMULATOR_PREFIX="${SIMULATOR_PREFIX:-}booted-" GITHUB_ENV=/dev/null scripts/ci-simulator.sh pick iPhone | sed -n 's/^Using simulator //p')
  xcrun simctl boot "$udid" 2> /dev/null || true
  xcrun simctl bootstatus "$udid" -b > /dev/null
  xcrun simctl install "$udid" build/derived/Build/Products/Debug-iphonesimulator/SvelteHost.app
  xcrun simctl launch "$udid" com.example.SvelteHost -catalog notifications > /dev/null
  status=0
  SIMULATOR_UDID=$udid run_tests \
    -resultBundlePath build/BootedUITests.xcresult \
    -parallel-testing-enabled NO \
    "$@" || status=$?
  xcrun simctl shutdown "$udid" 2> /dev/null || true
  return "$status"
}

run_ui_tests() {
  booted=$1
  selection=$2
  ui_test_workers
  rm -rf build/UITests.xcresult build/BootedUITests.xcresult

  set --
  only=
  separate=
  if [ -s "$selection" ]; then
    while IFS= read -r identifier; do
      case "$identifier" in
        "$booted" | "$booted"/*) separate="$separate -only-testing:$identifier" ;;
        *) set -- "$@" "-only-testing:$identifier" ;;
      esac
    done < "$selection"
    only=1
  elif [ -n "$booted" ]; then
    separate="-only-testing:$booted"
  fi

  pid=
  if [ -n "$separate" ]; then
    echo "xcodebuild's parallel clones boot when the tests start, and on a just-booted simulator the notification center refuses to schedule, so $booted runs at the same time on its own simulator that finished booting first. The app opens its notifications page there first, because the notification center starts on the first request and refuses to schedule while it loads. It can take minutes to answer under load, so the parallel run starts once it has answered."
    run_separately $separate > build/booted-ui-tests.log 2>&1 &
    pid=$!
    for _ in $(seq 300); do
      if ! kill -0 "$pid" 2> /dev/null || grep -q 'Tap "Allow notifications" Button' build/booted-ui-tests.log; then break; fi
      sleep 1
    done
  fi
  status=0
  if [ -z "$only" ] || [ "$#" -gt 0 ]; then
    run_tests \
      -resultBundlePath build/UITests.xcresult \
      -parallel-testing-enabled YES \
      -parallel-testing-worker-count "$workers" \
      ${booted:+"-skip-testing:$booted"} \
      "$@" || status=$?
  fi
  if [ -n "$pid" ]; then
    wait "$pid" || status=$?
    cat build/booted-ui-tests.log
  fi
  return "$status"
}
