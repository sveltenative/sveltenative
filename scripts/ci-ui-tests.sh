#!/bin/sh
set -eu

. "$(dirname "$0")/ui-test-lib.sh"

device=${1:-iPhone}
catalog="OpensAndAuditsTheFirstEighthOfTheCatalog OpensAndAuditsTheSecondEighthOfTheCatalog
  OpensAndAuditsTheThirdEighthOfTheCatalog OpensAndAuditsTheFourthEighthOfTheCatalog
  OpensAndAuditsTheFifthEighthOfTheCatalog OpensAndAuditsTheSixthEighthOfTheCatalog
  OpensAndAuditsTheSeventhEighthOfTheCatalog OpensAndAuditsTheEighthEighthOfTheCatalog"
case "$device" in
  duo)
    tests="$catalog ArrangesTwoPartsForTheSpaceItGets ReportsTheCameraOutsideTheSafeArea
      ShowsTheHingeOnlyOnAFoldableIPhone KeepsTheSceneAccessoryOutOfTheAppWindow"
    ;;
  ipad)
    tests="$catalog ShowsTabSectionsInTheSidebar BrowsesASplitView RunsATabSectionActionFromTheSidebar
      SelectsAndSortsTheRowsOfATable ShowsEveryPresentation RunsButtonsFromTheirKeyboardShortcuts
      SendsKeyPressesToTheFocusedElement"
    ;;
  *)
    tests=
    booted=SvelteHostUITests/NotificationsUITests
    ;;
esac

selection=build/ui-selection.txt
: > "$selection"
if [ -n "$tests" ]; then
  enumerate_tests
  for test in $tests; do
    identifier=$(jq -r --arg name "/test$test()" '.values[].enabledTests[].identifier | select(endswith($name))' build/tests.json)
    if [ -z "$identifier" ]; then
      echo "There's no UI test named test$test." >&2
      exit 1
    fi
    echo "${identifier%"()"}" >> "$selection"
  done
fi

run_ui_tests "${booted:-}" "$selection"

