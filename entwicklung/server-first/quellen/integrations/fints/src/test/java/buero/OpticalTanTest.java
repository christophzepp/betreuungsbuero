package buero;

import java.io.ByteArrayInputStream;
import java.awt.image.BufferedImage;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;
import javax.imageio.metadata.IIOMetadataNode;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.junit.jupiter.api.Test;
import org.kapott.hbci.manager.FlickerRenderer;
import static org.junit.jupiter.api.Assertions.*;

class OpticalTanTest {
    @Test void framesFollowHhdClockAndDataWithStableAlignment() throws Exception {
        String code="040A5B8C73";
        var expected=new ArrayList<Integer>();
        var done=new CountDownLatch(1);
        var reference=new FlickerRenderer(code) {
            @Override public void paint(boolean a,boolean b,boolean c,boolean d,boolean e) {
                expected.add((a?1:0)+(b?2:0)+(c?4:0)+(d?8:0)+(e?16:0));
            }
            @Override public void done(int iterations) { stop(); done.countDown(); }
        };
        reference.setFrequency(FlickerRenderer.FREQUENCY_MAX);
        reference.start();
        try {
            assertTrue(done.await(10,TimeUnit.SECONDS));
        } finally {
            reference.stop();
        }
        byte[] gif=OpticalTan.encode(code);
        var reader=ImageIO.getImageReadersByFormatName("gif").next();
        try (var input=new MemoryCacheImageInputStream(new ByteArrayInputStream(gif))) {
            reader.setInput(input);
            assertEquals(expected.size(),reader.getNumImages(true));
            for (int i=0;i<expected.size();i++) {
                BufferedImage frame=reader.read(i);
                assertEquals(100,frame.getWidth());
                assertEquals(40,frame.getHeight());
                assertEquals(-1,frame.getRGB(10,8));
                assertEquals(-1,frame.getRGB(90,8));
                int bits=0;
                for (int j=0;j<5;j++) {
                    if (frame.getRGB(10+j*20,24)==-1) bits|=1<<j;
                    assertEquals(0xff000000,frame.getRGB(j*20,24));
                }
                assertEquals(expected.get(i),bits);
                var metadata=reader.getImageMetadata(i);
                var root=(IIOMetadataNode)metadata.getAsTree(metadata.getNativeMetadataFormatName());
                var control=(IIOMetadataNode)root.getElementsByTagName("GraphicControlExtension").item(0);
                assertEquals("10",control.getAttribute("delayTime"));
                assertEquals(i==0?1:0,root.getElementsByTagName("ApplicationExtension").getLength());
            }
        } finally { reader.dispose(); }
    }

    @Test void rejectMalformedOrOversizedSignalsAndBoundResponseSize() throws Exception {
        for (String code:List.of("","012","01NN","15BF","FF"+"FF".repeat(256)))
            assertThrows(Main.Failure.class,()->OpticalTan.encode(code));
        assertTrue(Dialog.image(OpticalTan.encode("FF"+"A5".repeat(255))).length()<1000000);
    }
}
