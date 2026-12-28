#!/bin/bash
# Installs the reader and two stand-in partner apps on a running emulator, shows them orders and checks what was read.
set -uo pipefail
cd "$(dirname "$0")/.."; mkdir -p out/shots
P=com.madinahotel.reader; FAIL=0
# An emulator without hardware help is slow: SLOW=6 waits six times as long.
nap() { sleep $(($1 * ${SLOW:-1})); }
shot() { nap "${2:-2}"; adb exec-out screencap -p > "out/shots/$1.png"; }
show() { # <package> <rows> [notification]
  printf 'am start -W -n %s/com.madinahotel.fake.Orders --es rows "%s" %s >/dev/null\n' "$1" "$2" "${3:+--es notify \"$3\"}" > out/go.sh
  adb push -q out/go.sh /data/local/tmp/go.sh >/dev/null 2>&1; adb shell sh /data/local/tmp/go.sh; nap 3
}
saved() { adb shell cat /data/data/$P/shared_prefs/read.xml | sed 's/&quot;/"/g; s/\\\\\//\//g'; }
expect() { if saved | grep -qF -- "$1"; then echo "ok   $2"; else echo "FAIL $2"; FAIL=1; fi; }
refuse() { if saved | grep -qiF -- "$1"; then echo "FAIL $2"; FAIL=1; else echo "ok   $2"; fi; }

adb wait-for-device; adb root; sleep 3; adb wait-for-device
adb shell settings put global window_animation_scale 0
adb shell settings put global hide_error_dialogs 1
adb logcat -c
for a in reader fake-swiggy fake-zomato; do adb install -r out/$a.apk || exit 1; done
adb shell pm grant in.swiggy.partnerapp android.permission.POST_NOTIFICATIONS 2>/dev/null
adb shell am start -W -n $P/.MainActivity >/dev/null; shot 1-start 3

adb shell cmd notification allow_listener $P/$P.Notifications
adb shell settings put secure enabled_accessibility_services $P/$P.Screen
adb shell settings put secure accessibility_enabled 1
nap 4

# While another app is open, only the notification can be read.
adb shell input keyevent HOME; nap 1
show in.swiggy.partnerapp "3 Outlets Selected;;#3412::PREPARING;;1:20PM | ₹2855 | Paneer Butter Masala x 1, Chicken Biryani x 1, Coconut Pudding x 1....;;+ MORE;;NORTH STREET, 20TH MAIN;;#6738::PREPARING;;1:24PM | ₹535 | Butter Chapati x 1, Dal Fry x 2;;Rahul Sharma::9820012345" "Order #6738 from Rahul Sharma"
shot 2-swiggy-list
show com.application.services.partner "Accepting orders;;ID: 485776 4640::6:30 PM;;PREPARING::Sunita's 8th order;;1 x Chicken Handi::₹300;;4 x Tandoori Roti::₹60;;Total bill: ₹378::PAID"
shot 3-zomato
adb shell am start -W -n $P/.MainActivity >/dev/null; shot 4-read
expect '"id":"3412"' "Swiggy order seen"
expect '"cut":true' "Long Swiggy order is marked as cut"
expect '"id":"6738","items":[{"name":"Butter Chapati","qty":1},{"name":"Dal Fry","qty":2}],"amount":535' "Short Swiggy order read in full"
expect '"id":"4857764640","items":[{"name":"Chicken Handi","qty":1},{"name":"Tandoori Roti","qty":4}],"amount":378' "Zomato order read in full"
expect 'Swiggy notification' "Notification read"
for secret in Rahul Sharma Sunita 98200 "NORTH STREET"; do refuse "$secret" "Not saved: $secret"; done

# Opening the long order completes it.
show in.swiggy.partnerapp "Order #3412;;1 x Paneer Butter Masala::₹200;;1 x Chicken Biryani::₹155;;1 x Coconut Pudding::₹100;;6 x Butter Naan::₹2400;;Bill total::₹2855"
adb shell am start -W -n $P/.MainActivity >/dev/null; nap 2
expect '"name":"Butter Naan","qty":6' "Opened order is completed"
refuse '"cut":true' "Nothing is cut any more"

# Other apps stay unread, and the list survives a restart.
adb shell am start -W -a android.settings.SETTINGS >/dev/null; nap 3
refuse 'Network' "Settings app is not read"
adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity >/dev/null; shot 5-after-restart 3
adb shell input swipe 500 1500 500 200 200; shot 6-below 2
echo; saved | head -c 6000; echo
adb logcat -d -b crash | head -40
if adb logcat -d -b crash | grep -q "$P"; then echo "FAIL crash"; FAIL=1; fi
exit $FAIL
