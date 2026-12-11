-keep class dev.sveltenative.NativeHost { *; }
-keep class dev.sveltenative.CanvasBridge { *; }
-keep,allowobfuscation @interface com.facebook.proguard.annotations.DoNotStrip
-keep,allowobfuscation @interface com.facebook.jni.annotations.DoNotStrip
-keep @com.facebook.proguard.annotations.DoNotStrip class *
-keep @com.facebook.jni.annotations.DoNotStrip class *
-keepclassmembers class * {
  @com.facebook.proguard.annotations.DoNotStrip *;
  @com.facebook.jni.annotations.DoNotStrip *;
}
-keep class com.facebook.jni.** { *; }
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.hermes.intl.** { *; }
-keepclassmembers class * extends dev.sveltenative.NativeModule {
  *** __sn*(...);
  public void nativeObserve(int, boolean);
}
