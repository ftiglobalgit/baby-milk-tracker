# Band connection test

Checks one thing: does a tap on a Xiaomi Smart Band 10 reach an Android app through Mi Fitness, and does the reply come back?
It is separate from BoSip (package `com.babytracker.milk.bandtest`), so it never touches the real log.

- `band/`: the band app (Vela quick app). `tools/sign-keys.sh`, then `npm install && npm run release` gives `band/dist/*.rpk`.
- `phone/`: the phone app. Needs Xiaomi's `xms-wearable-lib` AAR in `phone/app/libs/`. It has no licence, so it is not committed.
  It is in Xiaomi's [interconnect demo](https://cdn.cnbj3-fusion.fds.api.mi-img.com/quickapp-vela/interconnect_dev_test_demo.zip).

Xiaomi only connects two apps that have the same package name and the same signing key, so both are signed with `keystore/app.keystore`.
