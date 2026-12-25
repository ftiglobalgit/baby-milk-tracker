package com.babytracker.milk

import com.babytracker.milk.data.AppIcon
import org.junit.Assert.assertEquals
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class AppIconTest {
    private val aliases = DocumentBuilderFactory.newInstance().newDocumentBuilder()
        .parse(File("src/main/AndroidManifest.xml")).getElementsByTagName("activity-alias")
        .let { list -> (0 until list.length).map { list.item(it) as Element } }

    @Test fun everyIconHasALauncherEntry() {
        assertEquals(AppIcon.ALL.map { ".${it.alias}" }.toSet(), aliases.map { it.getAttribute("android:name") }.toSet())
    }

    @Test fun onlyTheOriginalIconIsOnAtFirst() {
        assertEquals(listOf(".MainActivity"), aliases.filter { it.getAttribute("android:enabled") != "false" }
            .map { it.getAttribute("android:name") })
    }
}
